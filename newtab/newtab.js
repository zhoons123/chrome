// 새 탭 화면: 시계 · 검색창 등장 · 원정대 숙제 · 오늘의 일정 · 이번 주 밸패

import { el, replaceChildren, formatNumber } from '../lib/dom.js';
import { KEYS, getSettings } from '../lib/storage.js';
import {
  formatHM, formatDateLabel, formatRemaining, formatAgo, getNextWeeklyReset,
} from '../lib/time.js';
import { errorMessage } from '../lib/loa-api.js';
import {
  loadRoster, getCachedRoster, loadCalendar, getCachedCalendar, loadPatch, getCachedPatch,
} from '../lib/data.js';
import { ensureWeeklyReset, topCharacters, raidsFor, getChecks, toggleCheck } from '../lib/checklist.js';
import { RAIDS } from '../data/raids.js';
import { upcomingByType } from '../lib/schedule.js';
import { PATCH_SITE_URL } from '../lib/patch-api.js';

const $ = (id) => document.getElementById(id);

/* ───────── 시계 ───────── */
function startClock() {
  const tick = () => {
    $('clock').textContent = formatHM(new Date());
    $('today').textContent = formatDateLabel(new Date());
  };
  tick();
  setInterval(tick, 1000);
}

/* ───────── 검색창: 마우스 이동으로만 등장 (prd.md F2) ───────── */
const REVEAL_DISTANCE = 40; // 손떨림 같은 작은 움직임은 무시하기 위한 누적 거리(px)

function setupSearch() {
  const form = $('search');
  const input = $('search-input');
  let moved = 0;
  let last = null;

  const reveal = () => {
    document.removeEventListener('mousemove', onMove);
    form.classList.add('show');
    form.setAttribute('aria-hidden', 'false');
    input.tabIndex = 0;
    // 새 탭은 주소창이 포커스를 갖고 있어 바로 입력되지 않을 수 있다 — 그 경우 클릭하면 입력 가능
    input.focus({ preventScroll: true });
  };

  function onMove(e) {
    if (last) moved += Math.hypot(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
    if (moved >= REVEAL_DISTANCE) reveal();
  }
  document.addEventListener('mousemove', onMove);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text) chrome.search.query({ text, disposition: 'CURRENT_TAB' });
  });
}

/* ───────── 테마 전환 버튼 (오른쪽 아래) ───────── */
// 테마 값 자체는 theme-init.js(window.loaTheme)가 관리한다
function setupThemeToggle() {
  const btn = $('theme-toggle');
  const updateLabel = () => {
    const dark = window.loaTheme.current() === 'dark';
    btn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
    btn.title = dark ? '다크 모드 (누르면 라이트 모드)' : '라이트 모드 (누르면 다크 모드)';
  };
  let timer = null;
  btn.addEventListener('click', () => {
    // 전환하는 동안만 색 전환 애니메이션을 켠다 (평소에는 hover 등 다른 효과에 영향 없음)
    document.documentElement.classList.add('theme-switching');
    clearTimeout(timer);
    timer = setTimeout(() => document.documentElement.classList.remove('theme-switching'), 600);
    window.loaTheme.set(window.loaTheme.current() === 'dark' ? 'light' : 'dark');
    updateLabel();
  });
  // OS 테마를 따라 바뀌었을 때도 설명 문구를 맞춘다
  new MutationObserver(updateLabel).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  updateLabel();
}

/* ───────── 오른쪽 위 위젯 버튼 → 패널 열기/닫기 ───────── */
// 한 번에 패널 하나만 연다. 같은 버튼을 다시 누르거나, 바깥을 누르거나, Esc를 누르면 닫힌다.
function setupPanels() {
  const buttons = [...document.querySelectorAll('.dock-btn[data-panel]')];
  let openId = null;

  const setOpen = (id) => {
    openId = id;
    for (const btn of buttons) {
      const panel = $(btn.dataset.panel);
      const on = btn.dataset.panel === id;
      btn.setAttribute('aria-expanded', String(on));
      panel.classList.toggle('open', on);
      panel.inert = !on; // 닫힌 패널 안의 버튼에 Tab으로 들어가지 않게
    }
    document.body.classList.toggle('panel-open', Boolean(id));
    if (id) $(id).focus({ preventScroll: true });
  };

  for (const btn of buttons) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(openId === btn.dataset.panel ? null : btn.dataset.panel);
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openId) {
      const btn = buttons.find((b) => b.dataset.panel === openId);
      setOpen(null);
      btn?.focus();
    }
  });

  document.addEventListener('click', (e) => {
    if (!openId) return;
    if (e.target.closest('.panel, .dock')) return;
    setOpen(null);
  });
}

/* ───────── 공통: 안내 문구 ───────── */
function notice(message, { error = false, withSettings = false } = {}) {
  return el('p', { class: error ? 'notice error' : 'notice' },
    message,
    withSettings && el('button', { class: 'link-btn', type: 'button', onclick: openOptions }, '설정 열기'),
  );
}

function openOptions() {
  chrome.runtime.openOptionsPage();
}

/**
 * 크롬이 새 탭 아래에 보여 주는 '로아 새 탭' 바닥글과 같은 곳 — 이 확장 프로그램의 정보 페이지.
 * 바닥글은 크롬 화면이라 확장 프로그램이 지울 수 없으므로, 대신 이 버튼으로 같은 곳에 들어간다.
 */
async function openExtensionInfo() {
  const url = `chrome://extensions/?id=${chrome.runtime.id}`;
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id) chrome.tabs.update(tab.id, { url });
  else chrome.tabs.create({ url });
}

const SETTINGS_ERRORS = new Set(['NO_KEY', 'NO_CHARACTER', 'UNAUTHORIZED', 'NOT_FOUND']);

/* ───────── 원정대 숙제 (prd.md F3) ───────── */
let rosterCache = null;

async function renderRoster({ force = false } = {}) {
  const body = $('roster-body');
  const refreshBtn = $('roster-refresh');

  await ensureWeeklyReset();
  $('reset-info').textContent =
    `주간 초기화까지 ${formatRemaining(getNextWeeklyReset() - new Date())} · 매주 수요일 06:00`;

  // 1) 저장된 데이터로 먼저 그린다
  const cached = await getCachedRoster();
  const settings = await getSettings();
  if (cached && cached.mainCharacter === settings.mainCharacter) {
    rosterCache = cached;
    await drawRoster(cached);
  } else if (!body.childElementCount) {
    replaceChildren(body, notice('원정대 정보를 불러오는 중이에요…'));
  }

  // 2) 오래됐으면 새로 받아 다시 그린다
  refreshBtn.classList.add('spinning');
  try {
    const fresh = await loadRoster({ force });
    if (fresh !== rosterCache) {
      rosterCache = fresh;
      await drawRoster(fresh);
    }
  } catch (err) {
    // 3) 실패하면 위젯 안에 안내 (저장된 데이터가 있으면 그대로 두고 위에 안내만 추가)
    const msg = notice(err.message || errorMessage(err), { error: true, withSettings: SETTINGS_ERRORS.has(err.code) });
    if (rosterCache && !SETTINGS_ERRORS.has(err.code)) body.prepend(msg);
    else replaceChildren(body, msg);
  } finally {
    refreshBtn.classList.remove('spinning');
  }
}

async function drawRoster(cache) {
  const roster = cache.data || [];
  const checks = await getChecks();
  const top = new Set(topCharacters(roster).map((c) => c.name));
  $('roster-meta').textContent = `${roster.length}명 · ${formatAgo(cache.savedAt)} 갱신`;

  const list = el('ul', { class: 'roster' },
    el('li', { class: 'char roster-head', 'aria-hidden': 'true' },
      el('span', {}, ''), el('span', {}, '캐릭터'), el('span', {}, '직업'),
      el('span', { class: 'char-level' }, '아이템 레벨'), el('span', { class: 'char-power' }, '전투력')),
  );

  roster.forEach((c, i) => {
    const isTop = top.has(c.name);
    const row = el('li', { class: isTop ? 'char top' : 'char' },
      el('span', { class: 'char-rank' }, String(i + 1)),
      el('span', { class: 'char-name', title: c.name }, c.name),
      el('span', { class: 'char-class' }, c.className || '-'),
      el('span', { class: 'char-level' }, formatNumber(c.itemLevel)),
      el('span', { class: 'char-power' }, formatNumber(c.combatPower)),
    );
    if (isTop) row.append(raidChips(c, checks[c.name] || {}));
    list.append(row);
  });

  replaceChildren($('roster-body'), list);
  drawPatchFromCache(); // 내 직업이 바뀌었을 수 있으니 밸패 위젯도 다시 그린다
}

function raidChips(character, checked) {
  const wrap = el('div', { class: 'raids' });
  if (!RAIDS.length) {
    wrap.append(el('span', { class: 'raid-empty' }, '주간 레이드 목록 준비 중 (data/raids.js)'));
    return wrap;
  }
  const raids = raidsFor(character.itemLevel);
  if (!raids.length) {
    wrap.append(el('span', { class: 'raid-empty' }, '입장 가능한 레이드 없음'));
    return wrap;
  }
  for (const raid of raids) {
    const btn = el('button', {
      class: 'raid',
      type: 'button',
      'aria-pressed': String(Boolean(checked[raid.id])),
      title: `${raid.name} ${raid.difficulty} · ${raid.minLevel} · ${raid.gates}관문`,
    }, `${raid.name} ${raid.difficulty}`);
    btn.addEventListener('click', async () => {
      const on = await toggleCheck(character.name, raid.id);
      btn.setAttribute('aria-pressed', String(on));
    });
    wrap.append(btn);
  }
  return wrap;
}

/* ───────── 오늘의 일정 (prd.md F4) ───────── */
let calendarData = null;

async function renderSchedule() {
  const cached = await getCachedCalendar();
  if (cached) {
    calendarData = cached.data;
    drawSchedule();
  } else {
    replaceChildren($('schedule-body'), notice('일정을 불러오는 중이에요…'));
  }
  try {
    const fresh = await loadCalendar();
    calendarData = fresh.data;
    drawSchedule();
  } catch (err) {
    if (!calendarData) {
      replaceChildren($('schedule-body'),
        notice(err.message || errorMessage(err), { error: true, withSettings: SETTINGS_ERRORS.has(err.code) }));
    }
  }
}

async function drawSchedule() {
  if (!calendarData) return;
  const now = new Date();
  const settings = await getSettings();
  const groups = upcomingByType(calendarData, now);
  const enabled = Object.entries(settings.notify).filter(([, on]) => on).map(([k]) => k);
  $('schedule-meta').textContent = enabled.length ? `알림 ${settings.leadMinutes}분 전` : '알림 꺼짐';

  const list = el('ul', { class: 'events' });
  for (const g of groups) {
    // 카오스게이트는 알림을 켠 경우에만 보여 준다 (모험섬·필드보스는 항상)
    if (g.type === 'chaosGate' && !settings.notify.chaosGate) continue;
    const next = g.times[0];
    list.append(el('li', { class: 'event-row' },
      el('div', { class: 'event-title' },
        el('span', { class: 'event-name' }, `${g.emoji} ${g.label}`),
        next
          ? el('span', { class: 'event-next' }, `${formatHM(next)} · ${formatRemaining(next - now)} 뒤`)
          : el('span', { class: 'event-next none' }, '오늘 남은 일정 없음'),
      ),
      g.times.length > 0 && el('div', { class: 'event-times' },
        g.times.slice(0, 8).map((t, i) => el('span', { class: i === 0 ? 'time-chip next' : 'time-chip' }, formatHM(t)))),
      next && g.type === 'adventureIsland' && el('div', { class: 'event-islands' }, g.namesAt(next).join(' · ')),
    ));
  }
  replaceChildren($('schedule-body'), list);
}

/* ───────── 이번 주 밸패 (prd.md F5) ───────── */
let patchCache = null;

async function renderPatch() {
  $('patch-open').addEventListener('click', () => chrome.tabs.create({ url: PATCH_SITE_URL }));

  patchCache = await getCachedPatch();
  if (patchCache) drawPatchFromCache();
  else replaceChildren($('patch-body'), notice('밸패 정보를 불러오는 중이에요…'));

  try {
    patchCache = await loadPatch();
    drawPatchFromCache();
  } catch (err) {
    if (!patchCache?.data) replaceChildren($('patch-body'), notice(err.message, { error: true }));
  }
}

function drawPatchFromCache() {
  const patch = patchCache?.data;
  if (!patch) {
    if (patchCache) replaceChildren($('patch-body'), el('p', { class: 'patch-none' }, '아직 수집된 패치가 없어요.'));
    return;
  }
  const myJobs = [...new Set((rosterCache?.data || []).map((c) => c.className))];
  const changed = myJobs.filter((j) => patch.jobs[j] && sum(patch.jobs[j]) > 0);

  replaceChildren($('patch-body'),
    el('p', { class: 'patch-title' }, patch.title || '업데이트 내역 안내'),
    el('p', { class: 'patch-sub' }, `${patch.date} · 밸런스 변경 ${patch.changeCount}건`),
    changed.length
      ? el('div', { class: 'patch-jobs' }, changed.map((job) => el('div', { class: 'patch-job' },
        el('span', {}, job), badges(patch.jobs[job]))))
      : el('p', { class: 'patch-none' },
        myJobs.length ? '내 원정대 직업은 이번 패치에 변경이 없어요.' : '원정대를 불러오면 내 직업 변경을 보여 드려요.'),
  );
}

const sum = (c) => c.up + c.down + c.mixed + c.other;

function badges(c) {
  return el('span', { class: 'badges' },
    c.up > 0 && el('span', { class: 'badge up', title: '상향' }, `▲${c.up}`),
    c.down > 0 && el('span', { class: 'badge down', title: '하향' }, `▼${c.down}`),
    c.mixed + c.other > 0 && el('span', { class: 'badge mixed', title: '조정' }, `◆${c.mixed + c.other}`),
  );
}

/* ───────── 시작 ───────── */
function init() {
  startClock();
  setupSearch();
  setupThemeToggle();
  setupPanels();
  $('open-options').addEventListener('click', openOptions);
  $('open-info').addEventListener('click', openExtensionInfo);
  $('roster-refresh').addEventListener('click', () => renderRoster({ force: true }));

  renderRoster();
  renderSchedule();
  renderPatch();

  // 남은 시간 표시는 30초마다 갱신
  setInterval(drawSchedule, 30 * 1000);

  // 설정 화면에서 값을 바꾸면 바로 반영
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[KEYS.SETTINGS] || changes[KEYS.API_KEY]) {
      renderRoster();
      if (!calendarData) renderSchedule();
      else drawSchedule();
    }
  });
}

init();
