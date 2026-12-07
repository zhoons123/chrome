// 캐릭터 상세 모달 (prd.md F3 "캐릭터 상세 모달"): 원정대 숙제 카드의 닉네임을 누르면 그 캐릭터를 크게.
// 최대 1440×900, 작은 창에서는 화면 안에 맞춘다. 레이드 체크는 패널과 같은 저장소를 쓰고,
// 바꾸면 onToggle로 패널에 알려 패널도 같이 다시 그린다 (newtab/newtab.js).

import { el, svgEl, replaceChildren, formatNumber } from '../lib/dom.js';
import { raidsFor, raidQuota, clearedCount } from '../lib/checklist.js';
import { formatRemaining, formatAgo, getNextWeeklyReset } from '../lib/time.js';
import { dailiesFor, isDoneNow, isWeekly } from '../lib/daily-content.js';
import { errorMessage } from '../lib/loa-api.js';
import { isIconSrc } from '../lib/patch-api.js';

const $ = (id) => document.getElementById(id);

// { character, rank, total, isTop, getChecks, onToggle, dailyStore, daily, armoryStore, armory, armoryState }
// armoryState: 'loading' | 'ready' | 오류 문구
let current = null;

/**
 * @param {object} opts
 * @param {object} opts.character  { name, server, className, itemLevel, combatPower }
 * @param {number} opts.rank       원정대에서 아이템 레벨 순위 (1부터)
 * @param {number} opts.total      원정대 인원
 * @param {boolean} opts.isTop     레이드 체크 대상(상위 6명)인지
 * @param {() => object} opts.getChecks          지금 체크 상태 { 레이드 id: true }
 * @param {(raidId) => Promise<void>} opts.onToggle  체크를 바꾸고 패널을 다시 그린다
 */
export async function openCharacterModal(opts) {
  if (!opts) return;
  const { name } = opts.character;
  rosterOnly = false;
  const armory = await opts.armoryStore.cached(name);
  jobIcons = (await opts.jobIcons?.().catch(() => null)) || {};
  current = { ...opts, daily: await opts.dailyStore.get(name), armory, armoryState: armory ? 'ready' : 'loading' };
  draw();
  const dialog = $('char-modal');
  if (!dialog.open) dialog.showModal();
  $('char-modal-close').focus({ preventScroll: true });
  // 저장된 전투정보실로 먼저 그리고, 6시간이 지났으면 뒤에서 받아 다시 그린다 (skills.md S3 순서)
  if (!opts.armoryStore.isFresh(armory)) refreshArmory(name);
}

async function refreshArmory(name) {
  const store = current.armoryStore;
  let next;
  try {
    next = { armory: await store.load(name), armoryState: 'ready' };
  } catch (error) {
    next = { armoryState: errorMessage(error) };
  }
  // 받는 사이 모달을 닫았거나 다른 캐릭터로 바꿨으면 버린다
  if (!current || current.character.name !== name || !$('char-modal').open) return;
  current = { ...current, ...next };
  draw();
}

function draw() {
  const { isTop } = current;
  replaceChildren($('char-modal-body'),
    el('div', { class: 'cm-side' },
      profile(),
      armorySection()),
    // 오른쪽: 일일/주간 숙제 → 이번 주 레이드 → 맨 오른쪽 아래 "원정대 목록" 버튼 (사용자 결정, 2026-12-06 · 12-07)
    el('section', { class: 'cm-week' },
      el('h3', { class: 'cm-section-title' }, '일일/주간 숙제'),
      dailies(),
      el('h3', { class: 'cm-section-title' }, '이번 주 레이드'),
      isTop ? weekRaids() : el('p', { class: 'cm-note' }, '레이드 체크는 아이템 레벨 상위 6명만 해요.'),
      el('button', { class: 'cm-roster-open', id: 'cm-roster-open', type: 'button', onclick: showRoster }, '원정대 목록'),
    ),
  );
}

/* ───────── 원정대 목록 (모달을 닫지 않고 그 안에 덮어 띄움, 사용자 결정 2026-12-06) ─────────
 * 한 페이지에 20명(5열 × 4줄), 넘으면 ‹ › 로 넘긴다. 카드는 판을 빈틈없이 고르게 나눠 채운다 (줄 수만큼 1fr).
 * 카드 오른쪽 캐릭터 모습은 전투정보실 저장값을 쓰고, 저장된 게 없는 캐릭터만 한 명씩 받는다.
 */
const ROSTER_PAGE_SIZE = 20;
const ROSTER_COLUMNS = 5;
let rosterPage = 0;
let photoRun = 0; // 페이지를 넘기거나 닫으면 늘려서, 받던 사진 차례를 멈춘다
let jobIcons = {}; // 직업 이름 → 직업 아이콘 (밸패 사이트 응답, lib/data.js getJobIcons)
let rosterOnly = false; // 패널의 "원정대 목록"으로 열었으면 true — 그때 돌아가기 · Esc는 모달까지 닫는다

/** 원정대 패널의 "원정대 목록" 버튼: 모달을 원정대 목록 판부터 연다 (prd.md F3) */
export async function openRosterModal(opts) {
  if (!opts) return;
  await openCharacterModal(opts);
  rosterOnly = true;
  showRoster();
}

// 직업 아이콘은 모달을 열 때 읽어 둔다 — 여기서 기다리면 패널에서 바로 열 때 상세가 한 번 비친다
function showRoster() {
  if (!current) return;
  const list = current?.roster?.() || [];
  const at = list.findIndex((c) => c.name === current.character.name);
  rosterPage = at >= 0 ? Math.floor(at / ROSTER_PAGE_SIZE) : 0; // 지금 보는 캐릭터가 있는 페이지부터
  drawRoster(list);
  const box = $('cm-roster');
  box.hidden = false;
  box.querySelector('.cm-roster-back').focus({ preventScroll: true });
}

function drawRoster(list) {
  const pages = Math.max(1, Math.ceil(list.length / ROSTER_PAGE_SIZE));
  rosterPage = Math.min(Math.max(rosterPage, 0), pages - 1);
  const items = list.slice(rosterPage * ROSTER_PAGE_SIZE, (rosterPage + 1) * ROSTER_PAGE_SIZE);
  const cols = Math.min(ROSTER_COLUMNS, Math.max(items.length, 1));
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const turn = (delta) => () => { rosterPage += delta; drawRoster(list); };

  replaceChildren($('cm-roster'),
    el('div', { class: 'cm-roster-head' },
      el('button', { class: 'cm-roster-back', type: 'button', onclick: () => hideRoster() }, '← 돌아가기'),
      el('h3', { class: 'cm-roster-title', id: 'cm-roster-title' }, '원정대 목록'),
      el('span', { class: 'cm-roster-count' }, `${list.length}명`),
      pages > 1 && el('div', { class: 'cm-roster-pager' },
        el('button', { type: 'button', 'aria-label': '앞 페이지', disabled: rosterPage === 0, onclick: turn(-1) }, '‹'),
        el('span', { 'aria-live': 'polite' }, `${rosterPage + 1} / ${pages}`),
        el('button', { type: 'button', 'aria-label': '다음 페이지', disabled: rosterPage >= pages - 1, onclick: turn(1) }, '›'))),
    items.length
      ? el('ul', { class: 'cm-roster-list', style: `--cols: ${cols}; --rows: ${rows};` }, items.map(rosterCard))
      : el('p', { class: 'cm-note' }, '원정대 정보가 없어요.'));
  loadRosterPhotos(items);
}

function hideRoster({ focusButton = true } = {}) {
  const box = $('cm-roster');
  if (box.hidden) return false;
  box.hidden = true;
  photoRun += 1;
  if (rosterOnly) {
    // 목록만 보러 연 것이라 뒤의 상세를 보여 주지 않고 모달째 닫는다
    rosterOnly = false;
    const dialog = $('char-modal');
    if (dialog.open) dialog.close();
    return true;
  }
  if (focusButton) $('cm-roster-open')?.focus({ preventScroll: true });
  return true;
}

/** 직업 · 닉네임 · 아이템 레벨 · 전투력 + 오른쪽에 캐릭터 모습. 누르면 그 캐릭터의 상세로 바꾼다 */
function rosterCard(c) {
  const isCurrent = c.name === current.character.name;
  return el('li', {},
    el('button', {
      class: `cm-roster-card${isCurrent ? ' current' : ''}`,
      type: 'button',
      'aria-current': isCurrent ? 'true' : null,
      onclick: () => switchCharacter(c.name),
    },
      isCurrent && viewingMark(),
      el('span', { class: 'cm-roster-info' },
        jobIcon(c.className),
        el('span', { class: 'cm-roster-class' }, c.className || '-'),
        el('strong', { class: 'cm-roster-name' }, c.name),
        el('span', { class: 'cm-roster-ilvl' }, formatNumber(c.itemLevel)),
        c.combatPower != null && el('span', { class: 'cm-roster-power', title: '전투력', 'aria-label': `전투력 ${formatNumber(c.combatPower)}` }, formatNumber(c.combatPower))),
      el('span', { class: 'cm-roster-photo', 'data-name': c.name, 'aria-hidden': 'true' },
        el('span', { class: 'cm-roster-photo-mark' }, (c.className || '?').slice(0, 1)))));
}

/** 직업 이름 왼쪽 아이콘 — 밸패 사이트가 준 data:image/ 그림만. 없으면 이름만.
 * 원본은 흰색이라 라이트 모드에서 안 보여서, 모양만 따서(mask) 직업 글자색으로 칠한다 */
function jobIcon(className, cls = 'cm-roster-job-icon') {
  const src = jobIcons[className];
  if (!isIconSrc(src)) return null;
  const icon = el('span', { class: cls, 'aria-hidden': 'true' });
  icon.style.setProperty('--job-icon', `url("${src}")`);
  return icon;
}

/** 지금 보는 캐릭터 표시 — 눈 모양 아이콘 (화면 읽기 프로그램에는 "보는 중") */
function viewingMark() {
  return el('span', { class: 'cm-roster-viewing', role: 'img', 'aria-label': '보는 중', title: '보는 중' },
    svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z' }),
      svgEl('circle', { cx: 12, cy: 12, r: 3.2, fill: 'currentColor' })));
}

/** 그 카드의 사진 자리에 그림을 넣는다 (https 주소만) */
function setRosterPhoto(name, src) {
  if (typeof src !== 'string' || !src.startsWith('https://')) return;
  const slot = [...$('cm-roster').querySelectorAll('.cm-roster-photo')].find((n) => n.dataset.name === name);
  if (!slot || slot.querySelector('img')) return;
  // 그림을 못 불러오면 깨진 그림 대신 직업 첫 글자 자리로 되돌린다
  const img = el('img', {
    src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
    onerror: () => { img.remove(); slot.classList.remove('has-img'); },
  });
  slot.append(img);
  slot.classList.add('has-img');
}

/**
 * 저장된 사진은 바로, 저장된 게 없는 캐릭터만 한 명씩 받는다 (1분 100회 제한 — 몰아서 보내지 않음, agents.md 6장).
 * 오류(키 · 429 · 점검 · 네트워크)가 나면 남은 사람은 받지 않고 멈춘다 — 사진 자리만 남음.
 */
async function loadRosterPhotos(items) {
  const run = ++photoRun;
  const store = current?.armoryStore;
  if (!store) return;
  const missing = [];
  for (const c of items) {
    const entry = await store.cached(c.name);
    if (run !== photoRun) return;
    if (entry) setRosterPhoto(c.name, entry.data?.image);
    else missing.push(c.name);
  }
  for (const name of missing) {
    let entry;
    try {
      entry = await store.load(name);
    } catch {
      return;
    }
    if (run !== photoRun) return;
    setRosterPhoto(name, entry.data?.image);
  }
}

async function switchCharacter(name) {
  rosterOnly = false; // 카드를 골랐으면 그 캐릭터 상세를 보여 준다
  hideRoster({ focusButton: false });
  if (name === current.character.name) return;
  await openCharacterModal(current.openCharacter(name));
  $('char-modal-inner')?.scrollTo({ top: 0 });
}

/** 왼쪽 위: 직업 · 이름 · 서버 · 아이템 레벨 · 전투력 + 인게임 캐릭터 모습 */
function profile() {
  const { character: c, rank, total } = current;
  return el('section', { class: 'cm-profile' },
    el('div', { class: 'cm-class-row' },
      jobIcon(c.className, 'cm-job-icon'),
      el('span', { class: 'cm-class' }, c.className || '-')),
    el('h2', { class: 'cm-name', id: 'char-modal-name' }, c.name),
    el('span', { class: 'cm-server' }, [c.server, total && `원정대 ${total}명 중 ${rank}번째`].filter(Boolean).join(' · ')),
    el('div', { class: 'cm-stats' },
      stat('아이템 레벨', formatNumber(c.itemLevel), 'ilvl'),
      c.combatPower != null && stat('전투력', formatNumber(c.combatPower), 'power')),
    portrait(),
  );
}

/** 캐릭터 모습 — API가 준 https 그림만. 없으면(체험 · 아직 못 받음) 빈 자리에 안내 */
function portrait() {
  const src = current.armory?.data?.image;
  if (typeof src === 'string' && src.startsWith('https://')) {
    return el('figure', { class: 'cm-portrait' },
      el('img', { src, alt: `${current.character.name} 캐릭터 모습`, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }));
  }
  const text = current.armory?.demo ? '캐릭터 모습은 API 키를 넣으면 보여요'
    : current.armoryState === 'loading' ? '불러오는 중…' : '캐릭터 모습 없음';
  return el('figure', { class: 'cm-portrait empty' },
    el('span', { class: 'cm-portrait-mark', 'aria-hidden': 'true' }, (current.character.className || '?').slice(0, 1)),
    el('figcaption', {}, text));
}

function stat(label, value, kind) {
  return el('div', { class: `cm-stat ${kind}` },
    el('span', { class: 'cm-stat-label' }, label),
    el('strong', { class: 'cm-stat-value' }, value));
}

/** 이번 주 n / 3 막대 + 레이드 체크 카드 (패널과 같은 규칙: 캐릭터마다 3개까지) */
function weekRaids() {
  const raids = raidsFor(current.character.itemLevel);
  if (!raids.length) return el('p', { class: 'cm-note' }, '입장할 수 있는 레이드가 없어요.');
  const checks = current.getChecks();
  const quota = raidQuota(raids);
  const done = clearedCount(raids, checks);
  const full = done >= quota;

  return el('div', { class: 'cm-week-body' },
    el('div', { class: `cm-progress${full ? ' full' : ''}` },
      el('div', { class: 'cm-progress-text' },
        el('strong', {}, `${done} / ${quota}`),
        el('span', {}, full ? '이번 주 숙제 완료!' : `주간 초기화까지 ${formatRemaining(getNextWeeklyReset() - new Date())}`)),
      el('div', { class: 'cm-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(quota), 'aria-valuenow': String(done) },
        el('span', { style: `width: ${(done / quota) * 100}%` }))),
    el('div', { class: 'cm-raids' }, raids.map((raid) => {
      const on = Boolean(checks[raid.id]);
      const locked = full && !on;
      const box = el('input', { type: 'checkbox', class: 'raid-check', disabled: locked });
      box.checked = on;
      box.addEventListener('change', async () => {
        await current.onToggle(raid.id);
        draw(); // 패널이 다시 그려진 뒤 바뀐 체크 상태로 다시
      });
      return el('label', {
        class: `cm-raid${on ? ' done' : ''}${locked ? ' locked' : ''}`,
        // 모달에서는 입장 레벨을 표시하지 않는다 (사용자 결정, 2026-12-06)
        title: locked ? '이번 주 3개를 모두 체크했어요' : null,
      },
        box,
        el('span', { class: 'cm-raid-name' }, raid.name),
        on && el('span', { class: 'cm-raid-tag' }, '완료!')); // 체크하면 "완료!" (사용자 결정, 2026-12-07)
    })),
  );
}

/* ───────── 일일/주간 숙제 (prd.md F3 "일일/주간 숙제", data/dailies.js) ───────── */
/** 저장소를 바꾸고 바뀐 값으로 다시 그린다 */
async function saveDaily(change) {
  if (!current) return;
  const { name } = current.character;
  // 다시 그리면 체크박스가 새로 만들어지므로, 누르던 체크박스에 포커스를 돌려줘 키보드로 이어서 조작할 수 있게
  const focused = document.activeElement?.getAttribute('aria-label');
  current.daily = await change(current.dailyStore, name);
  await current.onDailyChange?.(); // 원정대 패널의 같은 칸도 (패널이 모달까지 다시 그려도 아래에서 한 번 더 그림)
  draw();
  if (focused) [...$('char-modal-body').querySelectorAll('[aria-label]')].find((n) => n.getAttribute('aria-label') === focused)?.focus();
}

/** 1730 이상: 혼돈의 균열 · 가디언 토벌 · 할의 모래시계 / 미만: 쿠르잔 전선 · 가디언 토벌 */
function dailies() {
  const list = dailiesFor(current.character.itemLevel);
  if (!list.length) return el('p', { class: 'cm-note' }, '표시할 일일/주간 숙제가 없어요.');
  return el('div', { class: 'cm-dailies' }, list.map(dailyCard));
}

/** 체크 카드 — 일일은 매일 06:00, 주간(할의 모래시계)은 수요일 06:00에 풀림. 카드 어디를 눌러도 체크 */
function dailyCard(d) {
  const weekly = isWeekly(d.id);
  const done = isDoneNow(current.daily, d.id);
  const box = el('input', { type: 'checkbox', class: 'raid-check', 'aria-label': `${d.name} 완료` });
  box.checked = done;
  box.addEventListener('change', () => saveDaily((store, name) => store.toggleDone(name, d.id)));

  return el('label', {
    class: `cm-daily${done ? ' done' : ''}`,
    title: weekly ? '주간 숙제 — 수요일 06:00에 풀려요' : '일일 숙제 — 매일 06:00에 풀려요',
  },
    el('span', { class: 'cm-daily-head' },
      box,
      el('span', { class: 'cm-daily-name' }, d.name),
      // 체크 전에는 언제 풀리는지(매일 · 주간), 체크하면 "완료!" (사용자 결정, 2026-12-07 — 예전엔 "오늘 함" · "이번 주 함")
      el('span', { class: `cm-daily-tag${done ? '' : ' period'}` }, done ? '완료!' : weekly ? '주간' : '매일')));
}

/* ───────── 전투정보실: 아크패시브 · 보석 · 각인 (lib/loa-api.js getArmory) ───────── */
const AP_KINDS = ['진화', '깨달음', '도약'];
const apClass = (kind) => ({ 진화: 'evo', 깨달음: 'enl', 도약: 'leap' })[kind] || '';

function armorySection() {
  const entry = current.armory;
  const state = current.armoryState;
  const data = entry?.data;
  const status = state === 'loading' ? '전투정보실을 불러오는 중…'
    : state !== 'ready' ? `${state}${entry ? ` (${formatAgo(entry.savedAt)} 정보)` : ''}`
      : entry?.demo ? '체험 모드 — 샘플 값이에요' : null;

  return el('section', { class: 'cm-armory' },
    status && el('p', { class: `cm-armory-status${state !== 'ready' && state !== 'loading' ? ' error' : ''}` }, status),
    el('h3', { class: 'cm-section-title' }, '아크패시브'),
    data ? arkPassive(data.arkPassive) : placeholder(),
    el('div', { class: 'cm-armory-pair' },
      el('div', {},
        el('h3', { class: 'cm-section-title' }, gemTitle(data?.gems)),
        data ? gems(data.gems) : placeholder()),
      el('div', {},
        el('h3', { class: 'cm-section-title' }, '각인'),
        data ? engravings(data.engravings) : placeholder())),
    // 보석 · 각인 밑에 아크그리드 (사용자 결정, 2026-12-06)
    el('h3', { class: 'cm-section-title' }, '아크그리드'),
    data ? arkGrid(data.arkGrid) : placeholder(),
  );
}

/** 아크그리드: 코어 6칸(자리 · 이름 · 등급 · 포인트 · 켜진 젬) + 효과 이름 · 레벨 */
function arkGrid(grid) {
  if (!grid) return empty('아크그리드는 새로고침하면 보여요.'); // 아크그리드를 넣기 전에 저장된 값
  if (!grid.cores?.length) return empty('장착한 아크그리드 코어가 없어요.');
  return el('div', { class: 'cm-grid' },
    el('ul', { class: 'cm-cores' }, grid.cores.map((c) => {
      const chaos = c.place.startsWith('혼돈');
      const icon = typeof c.icon === 'string' && c.icon.startsWith('https://')
        ? el('img', { src: c.icon, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
        : el('span', { class: 'cm-core-mark', 'aria-hidden': 'true' });
      return el('li', {
        class: `cm-core${chaos ? ' chaos' : ' order'}${c.grade === '고대' ? ' ancient' : ''}`,
        tabindex: '0',
        'aria-label': coreLabel(c),
      },
        coreTip(c),
        icon,
        el('span', { class: 'cm-core-text' },
          el('span', { class: 'cm-core-place' }, c.place || '코어'),
          el('strong', { class: 'cm-core-name' }, c.name)),
        el('span', { class: 'cm-core-side' },
          c.point != null && el('strong', { class: 'cm-core-point' }, `${c.point}P`),
          el('span', { class: 'cm-core-grade' }, [c.grade, c.gemsTotal ? `젬 ${c.gemsActive}/${c.gemsTotal}` : ''].filter(Boolean).join(' · '))));
    })),
    grid.effects?.length ? el('ul', { class: 'cm-grid-effects' }, grid.effects.map((e) =>
      el('li', {}, el('span', {}, e.name), e.level != null && el('strong', {}, `Lv.${e.level}`)))) : null);
}

/** 코어 포인트가 그 구간에 닿았는지 — 닿지 않은 구간은 회색 (사용자 결정, 2026-12-06) */
const reached = (core, option) => core.point != null && core.point >= option.point;

function coreLabel(c) {
  const opts = (c.options || []).map((o) => `${o.point}P ${o.text}${reached(c, o) ? '' : ' (미달)'}`);
  return [c.place, c.name, c.grade, c.point != null && `${c.point}P`, ...opts].filter(Boolean).join(', ');
}

/** 코어 말풍선: 자리 · 이름 · 등급 · 포인트 + 포인트 구간별 효과 */
function coreTip(c) {
  const options = c.options || [];
  return el('span', { class: 'cm-core-tip', role: 'tooltip', 'aria-hidden': 'true' },
    el('strong', { class: 'cm-core-tip-name' }, c.name),
    el('span', { class: 'cm-core-tip-meta' },
      [c.place, c.grade, c.point != null && `내 포인트 ${c.point}P`, c.gemsTotal && `젬 ${c.gemsActive}/${c.gemsTotal}`].filter(Boolean).join(' · ')),
    options.length
      ? el('ul', { class: 'cm-core-tip-list' }, options.map((o) =>
        el('li', { class: reached(c, o) ? 'on' : 'off' },
          el('b', {}, `${o.point}P`),
          el('span', {}, o.text))))
      : el('span', { class: 'cm-core-tip-empty' }, '코어 효과 정보가 없어요.'));
}

const placeholder = () => el('div', { class: 'cm-skeleton', 'aria-hidden': 'true' });
const empty = (text) => el('p', { class: 'cm-note small' }, text);

/** 진화 · 깨달음 · 도약 포인트 카드 + 그 밑에 고른 노드 */
function arkPassive(ap) {
  if (!ap?.points?.length) return empty('아크패시브 정보가 없어요.');
  return el('div', { class: 'cm-ap' }, AP_KINDS.map((kind) => {
    const point = ap.points.find((p) => p.name === kind);
    const nodes = ap.nodes.filter((n) => n.kind === kind);
    return el('div', { class: `cm-ap-col ${apClass(kind)}` },
      // 포인트는 이름 · 랭크 레벨 두 줄의 가운데 높이에 (사용자 결정, 2026-12-06)
      el('div', { class: 'cm-ap-head' },
        el('span', { class: 'cm-ap-label' },
          el('span', { class: 'cm-ap-name' }, kind),
          el('span', { class: 'cm-ap-desc' }, point?.desc || '-')),
        el('strong', { class: 'cm-ap-value' }, String(point?.value ?? 0))),
      el('ul', { class: 'cm-ap-nodes' }, nodes.map((n) => el('li', { title: n.text }, n.text))));
  }));
}

/** 보석 종류 한 글자 — 이름에 종류가 있으면 그대로, 광휘처럼 없으면 적용 효과로 (사용자 결정, 2026-12-06) */
const GEM_SHORT = { 겁화: '겁', 작열: '작', 멸화: '멸', 홍염: '홍' };
function gemShort(g) {
  if (GEM_SHORT[g.kind]) return GEM_SHORT[g.kind];
  if (/재사용|대기\s*시간/.test(g.effect || '')) return '작';
  if (/피해/.test(g.effect || '')) return '겁';
  return (g.kind || '').slice(0, 1);
}

/** "보석 (5겁, 6작)" — 멸화는 겁, 홍염은 작으로 함께 센다 (같은 역할의 옛 보석, 사용자 결정 2026-12-06) */
const GEM_GROUP = { 겁: '겁', 멸: '겁', 작: '작', 홍: '작' };
function gemTitle(list) {
  if (!list?.length) return '보석';
  const count = { 겁: 0, 작: 0 };
  for (const g of list) {
    const group = GEM_GROUP[gemShort(g)];
    if (group) count[group] += 1;
  }
  return `보석 (${count.겁}겁, ${count.작}작)`;
}

/* 보석은 겁(멸 포함) 줄 → 작(홍 포함) 줄로 나눠 놓고, 모두 합쳐 최대 3줄 (사용자 결정, 2026-12-06).
 * 한 줄 칸 수는 5칸부터 늘려 가며 3줄 안에 들어가는 가장 작은 값 — 보석 11개면 5칸으로 늘 3줄 이하 */
const GEM_MAX_ROWS = 3;
const GEM_MIN_COLUMNS = 5;

function gemColumns(groups) {
  const rowsFor = (cols) => groups.reduce((sum, g) => sum + Math.ceil(g.length / cols), 0);
  let cols = GEM_MIN_COLUMNS;
  while (rowsFor(cols) > GEM_MAX_ROWS && cols < Math.max(...groups.map((g) => g.length))) cols += 1;
  return cols;
}

/** 보석: 겁 · 작으로 나눈 묶음마다 레벨 높은 순 — "10겁" · "8작", 마우스를 올리거나 키보드로 고르면 보석 말풍선 */
function gems(list) {
  if (!list?.length) return empty('장착한 보석이 없어요.');
  const byGroup = { 겁: [], 작: [], 기타: [] };
  for (const g of list) byGroup[GEM_GROUP[gemShort(g)] || '기타'].push(g);
  const groups = Object.entries(byGroup).filter(([, items]) => items.length);
  const cols = gemColumns(groups.map(([, items]) => items));
  return el('div', { class: 'cm-gem-groups', style: `--gem-cols: ${cols};` },
    groups.map(([name, items]) => el('ul', { class: 'cm-gems', 'aria-label': `${name} 보석 ${items.length}개` }, items.map(gemTile))));
}

function gemTile(g) {
  const icon = typeof g.icon === 'string' && g.icon.startsWith('https://')
    ? el('img', { src: g.icon, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
    : el('span', { class: 'cm-gem-mark', 'aria-hidden': 'true' });
  const label = `${g.level ?? '-'}${gemShort(g)}`;
  return el('li', { class: `cm-gem${g.grade === '고대' ? ' ancient' : ''}`, tabindex: '0', 'aria-label': `${label} — ${gemTipText(g)}` },
    icon,
    el('strong', { class: 'cm-gem-level' }, label),
    gemTip(g));
}

/** 예전 캐시(이름 · 추가 효과를 저장하기 전)도 말풍선이 비지 않게 이름을 만들어 쓴다 */
const gemName = (g) => g.name || `${g.level ?? ''}레벨 ${g.kind}의 보석`.trim();

function gemTipText(g) {
  return [gemName(g), g.grade, g.skill, g.effect, g.option].filter(Boolean).join(', ');
}

function gemTip(g) {
  return el('span', { class: 'cm-gem-tip', role: 'tooltip', 'aria-hidden': 'true' },
    el('strong', { class: 'cm-gem-tip-name' }, gemName(g)),
    g.grade && el('span', { class: 'cm-gem-tip-grade' }, `${g.grade} 등급`),
    g.skill && el('span', { class: 'cm-gem-tip-skill' }, g.skill),
    g.effect && el('span', { class: 'cm-gem-tip-effect' }, g.effect),
    g.option && el('span', { class: 'cm-gem-tip-option' }, g.option));
}

/** 각인: 이름 · 등급 레벨 · 어빌리티 스톤 레벨 */
function engravings(list) {
  if (!list?.length) return empty('각인 정보가 없어요.');
  return el('ul', { class: 'cm-engravings' }, list.map((e) =>
    el('li', {},
      el('span', { class: 'cm-eng-name' }, e.name),
      el('span', { class: 'cm-eng-level' }, [e.grade, e.level != null && `Lv.${e.level}`].filter(Boolean).join(' ')),
      e.stone ? el('span', { class: 'cm-eng-stone', title: '어빌리티 스톤' }, `스톤 ${e.stone}`) : null)));
}

export function setupCharacterModal() {
  const dialog = $('char-modal');
  $('char-modal-close').addEventListener('click', () => dialog.close());
  // 어두운 바깥(::backdrop)을 누르면 닫는다 — 모달 상자 안을 누르면 target이 안쪽 요소
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고, 뒤의 원정대 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  // Esc는 원정대 목록이 떠 있으면 목록만 닫는다 (한 번 더 누르면 모달)
  dialog.addEventListener('cancel', (e) => { if (hideRoster()) e.preventDefault(); });
  dialog.addEventListener('close', () => hideRoster({ focusButton: false }));
  // 닫혀도 current는 비우지 않는다 — close 이벤트가 늦게 와서 다시 연 캐릭터까지 지우던 문제.
  // 닫힌 동안은 refreshCharacterModal이 dialog.open으로 건너뛴다.
}

/** 패널이 다시 그려졌을 때 모달이 열려 있으면 같은 캐릭터의 새 값으로 (새로고침 · 다른 탭에서 체크) */
export function refreshCharacterModal(findCharacter) {
  if (!current || !$('char-modal').open) return;
  const fresh = findCharacter(current.character.name);
  if (!fresh) return;
  current = { ...current, ...fresh };
  draw();
}
