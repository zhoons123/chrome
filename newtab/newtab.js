// 새 탭 화면: 검색창(search.js) · 바로가기(shortcuts-view.js) · 원정대 숙제 · 오늘의 일정 · 이번 주 밸패 · 거래소 시세(market-view.js)

import { el, svgEl, replaceChildren, formatNumber, truncateBytes } from '../lib/dom.js';
import { KEYS, LEAD_MINUTE_CHOICES, getSettings, saveSettings, getApiKey } from '../lib/storage.js';
import { DEMO_ROSTER, createDemoCheckStore, createDemoArmoryStore, demoCalendar } from '../lib/demo.js';
import { createDailyStore, dailiesFor, isDoneNow, isWeekly } from '../lib/daily-content.js';
import {
  formatHM, formatRemaining, formatAgo, getNextWeeklyReset,
} from '../lib/time.js';
import { errorMessage } from '../lib/loa-api.js';
import {
  loadRoster, getCachedRoster, loadCalendar, getCachedCalendar, loadPatch, getCachedPatch, getJobIcons, getPatchJobs, ARMORY_STORE,
} from '../lib/data.js';
import { ensureWeeklyReset, topCharacters, raidsFor, raidQuota, clearedCount, getChecks, toggleCheck } from '../lib/checklist.js';
import { RAIDS } from '../data/raids.js';
import { upcomingByType } from '../lib/schedule.js';
import { getEntryChecks, setEntered } from '../lib/daily-checks.js';
import { PATCH_SITE_URL, patchLabel } from '../lib/patch-api.js';
import { setupSearch } from './search.js';
import { setupPanels } from './panels.js';
import { setupBackground } from './background.js';
import { setupShortcuts, revealShortcuts } from './shortcuts-view.js';
import { setupWeather } from './weather-view.js';
import { setupMemo } from './memo.js';
import { setupRestore } from './restore-view.js';
import { setupSkinPicker } from './skin-view.js';
import { setupLauncher } from './launcher-view.js';
import { setupCloseAll } from './close-all.js';
import { setupGoogleBar } from './google-bar.js';
import { setupGuestbookText } from './guestbook-view.js';
import { setupStickers } from './sticker-view.js';
import { setupGallery } from './gallery.js';
import { setupMarket } from './market-view.js';
import { setupAuction } from './auction-view.js';
import { setupCharacterModal, openCharacterModal, openRosterModal, refreshCharacterModal } from './character-modal.js';
import { setupPatchModal, openPatchModal } from './patch-modal.js';
import { setupHelp } from './help-view.js';

const $ = (id) => document.getElementById(id);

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

/* ───────── 체험 모드 (prd.md F8) ───────── */
/** API 키가 없으면 체험 모드 — 키를 저장하면 storage 변경을 받아 바로 실제 데이터로 바뀐다 */
async function isDemoMode() {
  return !(await getApiKey());
}

/** 패널 맨 위 체험 모드 띠 */
function demoNotice(message) {
  return el('div', { class: 'demo-notice' },
    el('span', { class: 'demo-tag' }, '체험 모드'),
    el('span', { class: 'demo-text' }, message),
    el('button', { class: 'link-btn', type: 'button', onclick: openOptions }, 'API 키 넣기'));
}

// 닉네임은 18바이트(한글 9자)까지만 보여 주고 나머지는 "..." (전체 이름은 마우스를 올리면 보임)
const NAME_MAX_BYTES = 18;

const SETTINGS_ERRORS = new Set(['NO_KEY', 'NO_CHARACTER', 'UNAUTHORIZED', 'NOT_FOUND']);

/* ───────── 원정대 숙제 (prd.md F3) ───────── */
let rosterCache = null;

async function renderRoster({ force = false } = {}) {
  const body = $('roster-body');
  const refreshBtn = $('roster-refresh');

  await ensureWeeklyReset();

  // API 키가 없으면 샘플 원정대로 보여 준다 (prd.md F8)
  if (await isDemoMode()) {
    checkStore = demoCheckStore ??= createDemoCheckStore();
    dailyStore = demoDailyStore ??= createDailyStore({ persist: false });
    armoryStore = demoArmoryStore ??= createDemoArmoryStore();
    rosterCache = { savedAt: Date.now(), data: DEMO_ROSTER, demo: true };
    await drawRoster(rosterCache);
    return;
  }
  checkStore = REAL_CHECK_STORE;
  dailyStore = REAL_DAILY_STORE;
  armoryStore = ARMORY_STORE;
  if (rosterCache?.demo) rosterCache = null; // 체험 원정대 위에 오류 안내만 덧붙지 않게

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

/** 레이드 체크 상태를 읽고 바꾸는 곳 — 체험 모드에서는 저장하지 않는 메모리 버전으로 바뀐다 */
const REAL_CHECK_STORE = { get: getChecks, toggle: toggleCheck };
let checkStore = REAL_CHECK_STORE;
let demoCheckStore = null; // 새 탭 하나에서는 같은 체험 체크 상태를 유지

/** 캐릭터 상세 모달의 일일 숙제 저장소 — 체험 모드에서는 저장하지 않는 메모리 버전 (lib/daily-content.js) */
const REAL_DAILY_STORE = createDailyStore();
let dailyStore = REAL_DAILY_STORE;
let demoDailyStore = null;
// 캐릭터 상세 모달 왼쪽(캐릭터 모습 · 아크패시브 · 보석 · 각인) — 체험 모드는 샘플
let armoryStore = ARMORY_STORE;
let demoArmoryStore = null;

let rosterChecks = {}; // 지금 화면에 그린 체크 상태 { 캐릭터: { 레이드 id: true } }
let raidMembers = [];  // 레이드 체크 대상 (아이템 레벨 상위 6명)

/** 캐릭터가 이번 주 숙제(최대 3개)를 다 했는지 */
function isCleared(character) {
  const raids = raidsFor(character.itemLevel);
  return raids.length > 0 && clearedCount(raids, rosterChecks[character.name]) >= raidQuota(raids);
}

/** 이번 주 진행률: 상위 6명 각자 최대 3개씩 (6명이 모두 3개 이상이면 전체 18개) */
function weeklyProgress() {
  let done = 0;
  let total = 0;
  for (const c of raidMembers) {
    const raids = raidsFor(c.itemLevel);
    total += raidQuota(raids);
    done += clearedCount(raids, rosterChecks[c.name]);
  }
  return { done, total };
}

function isAllComplete() {
  const { done, total } = weeklyProgress();
  return total > 0 && done === total;
}

const RING_R = 22;
const RING_LEN = 2 * Math.PI * RING_R;

/** 진행률 링 + 남은 시간 (처음 한 번 만들고 이후에는 값만 바꿔서 링이 부드럽게 차오르게) */
function drawRosterSummary({ celebrate = false } = {}) {
  const box = $('roster-summary');
  const { done, total } = weeklyProgress();
  box.hidden = total === 0;
  if (!box.firstChild) {
    box.append(
      el('div', { class: 'ring-wrap' },
        svgEl('svg', { class: 'ring', viewBox: '0 0 56 56', 'aria-hidden': 'true' },
          svgEl('circle', { class: 'ring-track', cx: 28, cy: 28, r: RING_R }),
          svgEl('circle', {
            class: 'ring-value', cx: 28, cy: 28, r: RING_R,
            'stroke-dasharray': RING_LEN.toFixed(2), 'stroke-dashoffset': RING_LEN.toFixed(2),
          })),
        el('span', { class: 'ring-text' })),
      el('div', { class: 'summary-text' },
        el('strong', { class: 'summary-title' }),
        el('span', { class: 'summary-count' }),
        el('span', { class: 'summary-reset' })),
      // 원정대 전체 목록 — 캐릭터 카드 모양은 건드리지 않고 진행률 줄 오른쪽 끝에 작게 (사용자 결정, 2026-12-06)
      el('button', {
        class: 'link-chip roster-list-open', id: 'roster-list-open', type: 'button',
        onclick: () => openRosterModal(characterModalContext(rosterCache?.data?.[0]?.name)),
      }, '원정대 목록'),
    );
  }
  const ratio = total ? done / total : 0;
  const complete = total > 0 && done === total;
  const wrap = box.querySelector('.ring-wrap');
  wrap.classList.toggle('complete', complete);
  // 빈 링에서 시작해 값까지 차오르도록 다음 프레임에 바꾼다
  requestAnimationFrame(() => {
    box.querySelector('.ring-value').style.strokeDashoffset = (RING_LEN * (1 - ratio)).toFixed(2);
  });
  box.querySelector('.ring-text').textContent = `${Math.round(ratio * 100)}%`;
  box.querySelector('.summary-title').textContent = complete ? '이번 주 숙제 완료!' : '이번 주 숙제';
  box.querySelector('.summary-count').textContent = `레이드 ${done} / ${total}`;
  box.querySelector('.summary-reset').textContent =
    `주간 초기화까지 ${formatRemaining(getNextWeeklyReset() - new Date())}`;
  box.setAttribute('aria-label', `이번 주 숙제 ${total}개 중 ${done}개 완료`);
  if (celebrate) burstSparkles(wrap);
}

/** 원정대 숙제를 다 끝낸 순간 링에서 금빛 조각이 퍼지는 효과 (움직임 줄이기 설정이면 CSS에서 숨김) */
function burstSparkles(wrap) {
  const SPARK_COUNT = 10;
  const sparks = Array.from({ length: SPARK_COUNT }, (_, i) =>
    el('span', { class: 'spark', style: `--a: ${(360 / SPARK_COUNT) * i}deg` }));
  wrap.classList.add('celebrate');
  wrap.append(...sparks);
  setTimeout(() => {
    sparks.forEach((s) => s.remove());
    wrap.classList.remove('celebrate');
  }, 1200);
}

async function drawRoster(cache) {
  const roster = cache.data || [];
  rosterChecks = await checkStore.get();
  const dailyChecks = await dailyStore.getAll();
  raidMembers = RAIDS.length ? topCharacters(roster) : [];
  const top = new Set(raidMembers.map((c) => c.name));
  $('roster-meta').textContent = cache.demo
    ? `체험 · ${roster.length}명`
    : `${roster.length}명 · ${formatAgo(cache.savedAt)} 갱신`;
  drawRosterSummary();

  const list = el('ul', { class: 'roster' });
  if (cache.demo) list.append(el('li', { class: 'roster-demo' }, demoNotice('샘플 원정대예요. 체크는 저장되지 않아요.')));

  // 한 줄 = 왼쪽(직업 · 캐릭터 · 아이템 레벨을 위에서 아래로) + 오른쪽(레이드 체크박스 세로 한 줄)
  // 무엇인지 보면 알 수 있어서 칸 제목과 순번은 두지 않는다
  for (const c of roster) {
    const isTop = top.has(c.name);
    const row = el('li', { class: `char${isTop ? ' top' : ''}${isTop && isCleared(c) ? ' cleared' : ''}` },
      el('div', { class: 'char-info' },
        el('span', { class: 'char-class' }, c.className || '-'),
        // 닉네임을 누르면 캐릭터 상세 모달 (prd.md F3, newtab/character-modal.js)
        el('button', {
          class: 'char-name', type: 'button', title: `${c.name} — 눌러서 자세히 보기`,
          onclick: () => openCharacterModal(characterModalContext(c.name)),
        }, truncateBytes(c.name, NAME_MAX_BYTES)),
        el('span', { class: 'char-level' },
          el('span', { class: 'char-ilvl' }, formatNumber(c.itemLevel)),
          // 전투력은 따로 표시 없이 아이템 레벨 밑에 작게 (값이 없으면 생략)
          c.combatPower != null && el('span', { class: 'char-power', title: '전투력' }, formatNumber(c.combatPower)))),
    );
    if (isTop) row.append(dailyChips(c, dailyChecks[c.name] || { done: {} }), raidChips(c, rosterChecks[c.name] || {}));
    list.append(row);
  }

  replaceChildren($('roster-body'), list);
  rosterFit.disconnect();
  rosterFit.observe(list); // 패널이 처음 열릴 때 · 카드 높이가 바뀔 때마다 다시 맞춘다
  drawPatchFromCache(); // 내 직업이 바뀌었을 수 있으니 밸패 위젯도 다시 그린다
  refreshCharacterModal(characterModalContext); // 모달이 열려 있으면 새 값으로
}

/** 원정대 목록 칸을 상위 6명의 마지막 카드 아래 끝에 딱 맞춘다 (사용자 결정, 2026-12-10)
 *  7번째부터는 스크롤 — 화면이 모자라면 패널 max-height(CSS)가 먼저 막는다 */
function fitRosterHeight() {
  const body = $('roster-body');
  if (!body || !body.offsetHeight) return; // 아직 화면에 그려지지 않음 — 그려지면 ResizeObserver가 다시 부른다
  const tops = body.querySelectorAll('li.char.top');
  const last = tops[tops.length - 1];
  if (!last) {
    body.style.maxHeight = '';
    return;
  }
  // 닫힌 패널은 scale(0.98)이 걸려 있어 화면 크기를 실제 크기로 되돌려 잰다
  const scale = body.getBoundingClientRect().height / (body.offsetHeight || 1) || 1;
  const pad = parseFloat(getComputedStyle(body).paddingBottom) || 0;
  const end = (last.getBoundingClientRect().bottom - body.getBoundingClientRect().top) / scale + body.scrollTop + pad;
  body.style.maxHeight = `${Math.ceil(end)}px`;
}
const rosterFit = new ResizeObserver(() => fitRosterHeight());
// 패널을 열 때도 다시 잰다 — 닫힌 패널은 크기가 그대로라 ResizeObserver가 다시 불리지 않는다
const rosterPanel = document.getElementById('panel-roster');
if (rosterPanel) new MutationObserver(() => requestAnimationFrame(fitRosterHeight)).observe(rosterPanel, { attributes: true, attributeFilter: ['class'] });
window.addEventListener('resize', () => requestAnimationFrame(fitRosterHeight));
document.fonts?.ready.then(() => requestAnimationFrame(fitRosterHeight)); // 글꼴이 늦게 오면 카드 높이가 바뀜

/** 캐릭터 상세 모달에 넘길 값 — 지금 그린 원정대 · 체크 상태 기준. 체크를 바꾸면 패널도 다시 그린다 */
function characterModalContext(name) {
  const roster = rosterCache?.data || [];
  const index = roster.findIndex((c) => c.name === name);
  if (index < 0) return null;
  return {
    character: roster[index],
    rank: index + 1,
    total: roster.length,
    isTop: raidMembers.some((c) => c.name === name),
    getChecks: () => rosterChecks[name] || {},
    dailyStore,
    armoryStore,
    // 모달 안 "원정대 목록": 원정대 전체(아이템 레벨 순)와, 카드를 누르면 그 캐릭터로 바꿀 값
    roster: () => rosterCache?.data || [],
    openCharacter: (other) => characterModalContext(other),
    jobIcons: getJobIcons, // 밸패 사이트의 직업 아이콘 — 키가 필요 없어 체험 모드도 실제 아이콘
    // 모달에서 일일/주간 숙제를 체크하면 패널의 같은 칸도 다시 그린다
    onDailyChange: () => drawRoster(rosterCache),
    onToggle: async (raidId) => {
      const wasComplete = isAllComplete();
      await checkStore.toggle(name, raidId);
      await drawRoster(rosterCache);
      if (!wasComplete && isAllComplete()) drawRosterSummary({ celebrate: true });
    },
  };
}

/* 일일/주간 숙제 칸 — 레이드 칸 왼쪽, 짧은 이름(카던 · 가토 · 할모시). 모달과 같은 저장소 · 같은 초기화.
 * 진행률 링(weeklyProgress)은 레이드만 세므로 여기서는 링을 건드리지 않는다 (사용자 결정, 2026-12-06) */
function dailyChips(character, entry) {
  const wrap = el('div', { class: 'raids dailies' });
  for (const d of dailiesFor(character.itemLevel)) {
    const weekly = isWeekly(d.id);
    const box = el('input', { type: 'checkbox', class: 'raid-check', 'aria-label': `${d.name} (${weekly ? '주간' : '일일'})` });
    box.checked = isDoneNow(entry, d.id);
    const label = el('label', { class: `raid daily${box.checked ? ' done' : ''}`, title: `${d.name} — ${weekly ? '수요일' : '매일'} 06:00에 풀려요` },
      box, el('span', {}, d.short || d.name));
    box.addEventListener('change', async () => {
      const next = await dailyStore.toggleDone(character.name, d.id);
      box.checked = isDoneNow(next, d.id);
      label.classList.toggle('done', box.checked);
    });
    wrap.append(label);
  }
  return wrap;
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
    // 이름 옆 체크박스. 체크 상태는 바로 저장되고 다음 수요일 06:00에 초기화된다
    const box = el('input', { type: 'checkbox', class: 'raid-check' });
    box.checked = Boolean(checked[raid.id]);
    const label = el('label', { class: 'raid', title: `입장 ${raid.minLevel}`, dataset: { title: `입장 ${raid.minLevel}` } }, box, el('span', {}, raid.name));
    label.classList.toggle('done', box.checked);
    box.addEventListener('change', async () => {
      const wasComplete = isAllComplete();
      const on = await checkStore.toggle(character.name, raid.id);
      box.checked = on;
      label.classList.toggle('done', on);
      // 화면의 체크 상태도 맞춰 두고 카드 금테 · 진행률 링을 갱신한다
      const mine = { ...(rosterChecks[character.name] || {}) };
      if (on) mine[raid.id] = true;
      else delete mine[raid.id];
      rosterChecks = { ...rosterChecks, [character.name]: mine };
      label.closest('.char')?.classList.toggle('cleared', isCleared(character));
      lockExtraRaids(wrap, raids);
      drawRosterSummary({ celebrate: !wasComplete && isAllComplete() });
    });
    wrap.append(label);
  }
  lockExtraRaids(wrap, raids);
  return wrap;
}

/**
 * 한 주에 3개까지만 (prd.md F3): 3개를 체크하면 체크 안 된 나머지 체크박스를 비활성화하고,
 * 하나를 풀면 다시 켠다. 레이드가 3개 이하인 캐릭터는 아무것도 잠기지 않는다.
 */
function lockExtraRaids(wrap, raids) {
  const boxes = [...wrap.querySelectorAll('.raid-check')];
  const full = boxes.filter((b) => b.checked).length >= raidQuota(raids);
  for (const box of boxes) {
    const locked = full && !box.checked;
    box.disabled = locked;
    const label = box.closest('.raid');
    label.classList.toggle('locked', locked);
    label.title = locked ? '이번 주 3개를 모두 체크했어요' : label.dataset.title;
  }
}

/* ───────── 오늘의 일정 (prd.md F4) ───────── */
let calendarData = null;
let calendarIsDemo = false;
let demoEntered = {}; // 체험 모드의 "오늘 입장" 체크 — 실제 알림 설정에 영향을 주지 않게 저장하지 않는다

async function renderSchedule() {
  // API 키가 없으면 오늘 날짜에 맞춘 샘플 일정 (알림은 예약하지 않음, prd.md F8)
  calendarIsDemo = await isDemoMode();
  if (calendarIsDemo) {
    calendarData = demoCalendar();
    drawSchedule();
    return;
  }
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

/** 패널 위 알림 안내 — 카오스게이트만 5분 전 고정이라 켠 종류에 따라 문구가 달라진다 (prd.md F4) */
/**
 * 패널 제목 오른쪽 "알림 설정 [10분 ▾] 전" (사용자 결정, 2026-12-07 — 처음엔 "[10분 ▾] 전 알림 설정") — 고르면 바로 저장하고, 서비스 워커가 설정이 바뀐 것을 보고 알림을 다시 예약한다.
 * 카오스게이트도 같은 시간 (사용자 결정, 2026-12-07 — 예전엔 "알림 10분 전 · 카게 5분 전"으로 따로).
 * 30초마다 다시 그려도 고르는 중인 목록이 닫히지 않게 select는 한 번만 만든다.
 */
function drawAlertSetting(leadMinutes, anyOn) {
  const meta = $('schedule-meta');
  let select = meta.querySelector('select');
  if (!select) {
    select = el('select', { class: 'lead-select', 'aria-label': '일정 시작 몇 분 전에 알릴지' },
      LEAD_MINUTE_CHOICES.map((m) => el('option', { value: String(m) }, `${m}분`)));
    select.addEventListener('change', async () => {
      await saveSettings({ leadMinutes: Number(select.value) });
      drawSchedule();
    });
    replaceChildren(meta, el('span', { class: 'lead-text' }, '알림 설정'), select, el('span', { class: 'lead-text' }, '전'));
  }
  if (document.activeElement !== select) select.value = String(leadMinutes);
  // 종류별 알림을 모두 꺼 두었으면 흐리게 + 이유를 말풍선으로
  meta.classList.toggle('off', !anyOn);
  meta.title = anyOn ? '' : '바탕화면 알림이 모두 꺼져 있어요 — 설정에서 켤 수 있어요';
}

async function drawSchedule() {
  if (!calendarData) return;
  const now = new Date();
  const settings = await getSettings();
  const groups = upcomingByType(calendarData, now);
  const enabled = Object.entries(settings.notify).filter(([, on]) => on).map(([k]) => k);
  drawAlertSetting(settings.leadMinutes, enabled.length > 0);

  const entered = calendarIsDemo ? demoEntered : await getEntryChecks(now.getTime());

  const list = el('ul', { class: 'events' });
  for (const g of groups) {
    const next = g.times[0];
    const done = Boolean(entered[g.type]);
    list.append(el('li', { class: done ? 'event-row entered' : 'event-row' },
      el('div', { class: 'event-title' },
        // 종류 아이콘 없이 이름만 (사용자 결정, 2026-12-08)
        el('span', { class: 'event-name' }, g.label),
        // 오늘 일정이 아예 없는 종류(예: 카오스게이트가 없는 날)는 체크할 일이 없으니 숨긴다
        g.hasToday && entryCheck(g, done),
        next
          // 다음 시작 시각만 — 남은 시간은 맨 위 다음 일정 카드에서 (사용자 결정, 2026-12-06)
          ? el('span', { class: 'event-next' }, formatHM(next))
          : el('span', { class: 'event-next none' }, '오늘 남은 일정 없음'),
      ),
      next && g.type === 'adventureIsland' && el('div', { class: 'event-islands' }, g.namesAt(next).join(' · ')),
    ));
  }
  replaceChildren($('schedule-body'),
    calendarIsDemo && demoNotice('오늘 날짜에 맞춘 샘플 일정이에요. 알림은 보내지 않아요.'),
    nextEventCard(groups, entered, now),
    list);
}

/** 패널 맨 위: 가장 가까운 일정을 크게 ("오늘 입장"을 체크한 종류는 건너뜀).
 *  같은 시각에 시작하는 종류가 여럿이면 모두 보여 준다 (예: 필드보스 · 카오스게이트 20:00, 사용자 결정 2026-12-05) */
function nextEventCard(groups, entered, now) {
  const candidates = groups
    .filter((g) => !entered[g.type] && g.times.length)
    .map((g) => ({ group: g, time: g.times[0] }));
  if (!candidates.length) {
    return el('div', { class: 'next-card none' },
      el('span', { class: 'next-kind' }, '다음 일정'),
      el('strong', { class: 'next-empty' }, '오늘 남은 일정이 없어요'));
  }
  const first = Math.min(...candidates.map((c) => c.time.getTime()));
  // 분 단위로 같으면 겹치는 일정으로 본다 (캘린더 시각에 초가 섞여 와도 같이 묶이게)
  const sameMinute = (t) => Math.floor(t.getTime() / 60000) === Math.floor(first / 60000);
  const together = candidates.filter((c) => sameMinute(c.time));
  const time = together[0].time;
  const island = together.find((c) => c.group.type === 'adventureIsland');
  const names = island ? island.group.namesAt(time).join(' · ') : '';
  return el('div', { class: 'next-card', dataset: { types: together.map((c) => c.group.type).join(' ') } },
    el('span', { class: 'next-kind' }, '다음 일정'),
    el('div', { class: 'next-kinds' },
      together.map(({ group }) => el('span', { class: 'next-kind-chip' }, group.label))),
    el('div', { class: 'next-main' },
      el('strong', { class: 'next-time' }, formatHM(time)),
      // "41분 남음" (사용자 결정, 2026-12-06 — 예전엔 "뒤"). 1분 이하면 "곧 시작"
      el('span', { class: 'next-left' }, time - now <= 60 * 1000 ? '곧 시작' : `${formatRemaining(time - now)} 남음`)),
    names && el('span', { class: 'next-names' }, names));
}

/** "오늘 입장" 체크박스 — 체크하면 다음 05:55까지 이 종류의 알림·배너를 보내지 않는다 */
function entryCheck(group, done) {
  const box = el('input', { type: 'checkbox', class: 'entry-check' });
  box.checked = done;
  box.addEventListener('change', async () => {
    if (calendarIsDemo) {
      demoEntered = { ...demoEntered, [group.type]: box.checked };
      if (!box.checked) delete demoEntered[group.type];
    } else {
      await setEntered(group.type, box.checked);
    }
    drawSchedule();
  });
  return el('label', {
    class: 'entry',
    title: done ? '다음 05:55까지 알림 꺼짐' : '체크하면 다음 05:55까지 알림을 보내지 않아요',
  }, box, el('span', {}, '오늘 입장'));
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
    el('p', { class: 'patch-title', title: patch.title || '' }, patchLabel(patch.title)),
    badgeLegend(),
    changed.length
      ? el('div', { class: 'patch-jobs' }, changed.map((job) => el('div', { class: 'patch-job' },
        // 직업 이름을 누르면 그 직업의 변경 내용 모달 (prd.md F5 "직업 상세 모달")
        el('button', { class: 'patch-job-name', type: 'button', title: `${job} 변경 내용 보기`, onclick: () => openPatchJob(job, patch) }, job),
        badges(patch.jobs[job]))))
      : el('p', { class: 'patch-none' },
        myJobs.length ? '내 원정대 직업은 이번 패치에 변경이 없어요.' : '원정대를 불러오면 내 직업 변경을 보여 드려요.'),
  );
}

const sum = (c) => c.up + c.down + c.mixed + c.other;

/** 배지 종류 — 표시 순서이자 제목 밑 설명 순서 */
const BADGE_KINDS = [
  { key: 'up', label: '버프', mark: '▲', count: (c) => c.up },
  { key: 'down', label: '너프', mark: '▼', count: (c) => c.down },
  { key: 'mixed', label: '조정', mark: '◆', count: (c) => c.mixed + c.other },
];

/** 건수가 있는 배지만 오른쪽 끝에 붙여 표시 */
async function openPatchJob(job, patch) {
  const [details, icons] = await Promise.all([getPatchJobs(), getJobIcons()]);
  openPatchModal({
    job, patch, details, jobIcon: icons[job],
    siteUrl: PATCH_SITE_URL,
    openTab: (url) => chrome.tabs.create({ url }),
  });
}

function badges(c) {
  return el('span', { class: 'badges' }, BADGE_KINDS.map((k) => {
    const n = k.count(c);
    return n > 0 && el('span', { class: `badge ${k.key}`, title: k.label }, `${k.mark}${n}`);
  }));
}

/** 제목 바로 밑 한 줄: 각 배지가 무엇인지 ("▲ 버프 ▼ 너프 ◆ 조정") */
function badgeLegend() {
  return el('p', { class: 'patch-legend' },
    BADGE_KINDS.map((k) => el('span', { class: `legend ${k.key}` }, `${k.mark} ${k.label}`)));
}

/* ───────── 시작 ───────── */
function init() {
  setupSearch({ onReveal: revealShortcuts });
  setupShortcuts();
  setupThemeToggle();
  setupBackground();
  setupPanels();
  $('open-options').addEventListener('click', openOptions);
  $('roster-refresh').addEventListener('click', () => renderRoster({ force: true }));

  renderRoster();
  renderSchedule();
  renderPatch();
  setupWeather();
  setupMemo();
  setupRestore();
  setupSkinPicker();
  setupLauncher();
  setupCloseAll();
  setupGoogleBar();
  setupGuestbookText();
  setupStickers();
  setupGallery();
  setupMarket();
  setupAuction();
  setupCharacterModal();
  setupPatchModal();
  setupHelp({ openOptions }); // 처음 설치 안내 · 단축키 도움말 (prd.md F18)

  // 남은 시간 표시는 30초마다 갱신
  setInterval(drawSchedule, 30 * 1000);

  // 설정 화면에서 값을 바꾸면 바로 반영
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    // 다른 새 탭에서 "오늘 입장"을 체크했을 때도 맞춰 다시 그린다
    if (changes[KEYS.DAILY_CHECKS] && calendarData) drawSchedule();
    if (changes[KEYS.SETTINGS] || changes[KEYS.API_KEY]) {
      renderRoster();
      // 키가 생기거나 없어지면 체험 일정 ↔ 실제 일정을 바꿔야 하므로 다시 불러온다
      if (!calendarData || changes[KEYS.API_KEY]) renderSchedule();
      else drawSchedule();
    }
  });
}

init();
