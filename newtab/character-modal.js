// 캐릭터 상세 모달 (prd.md F3 "캐릭터 상세 모달"): 원정대 숙제 카드의 닉네임을 누르면 그 캐릭터를 크게.
// 최대 1440×900, 작은 창에서는 화면 안에 맞춘다. 레이드 체크는 패널과 같은 저장소를 쓰고,
// 바꾸면 onToggle로 패널에 알려 패널도 같이 다시 그린다 (newtab/newtab.js).

import { el, svgEl, replaceChildren, formatNumber } from '../lib/dom.js';
import { raidsFor, raidQuota, clearedCount } from '../lib/checklist.js';
import { RAIDS } from '../data/raids.js';
import { formatRemaining, getNextWeeklyReset } from '../lib/time.js';
import { dailiesFor, isDoneToday } from '../lib/daily-content.js';
import { REST_GAUGE_MAX, REST_GAUGE_STEP } from '../data/dailies.js';

const $ = (id) => document.getElementById(id);

let current = null; // { character, rank, total, isTop, getChecks, onToggle, dailyStore, daily }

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
  current = { ...opts, daily: await opts.dailyStore.get(opts.character.name) };
  draw();
  const dialog = $('char-modal');
  if (!dialog.open) dialog.showModal();
  $('char-modal-close').focus({ preventScroll: true });
}

function draw() {
  const { character: c, rank, total, isTop } = current;
  replaceChildren($('char-modal-body'),
    el('section', { class: 'cm-profile' },
      el('span', { class: 'cm-class' }, c.className || '-'),
      el('h2', { class: 'cm-name', id: 'char-modal-name' }, c.name),
      el('span', { class: 'cm-server' }, [c.server, total && `원정대 ${total}명 중 ${rank}번째`].filter(Boolean).join(' · ')),
      el('div', { class: 'cm-stats' },
        stat('아이템 레벨', formatNumber(c.itemLevel), 'ilvl'),
        c.combatPower != null && stat('전투력', formatNumber(c.combatPower), 'power')),
    ),
    el('section', { class: 'cm-week' },
      el('h3', { class: 'cm-section-title' }, '이번 주 레이드'),
      isTop ? weekRaids() : el('p', { class: 'cm-note' }, '레이드 체크는 아이템 레벨 상위 6명만 해요.'),
      el('h3', { class: 'cm-section-title' }, '일일 숙제'),
      dailies(),
      el('h3', { class: 'cm-section-title' }, '레이드 입장 레벨'),
      ladder(c.itemLevel),
    ),
  );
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
        title: locked ? '이번 주 3개를 모두 체크했어요' : `입장 ${raid.minLevel}`,
      },
        box,
        el('span', { class: 'cm-raid-name' }, raid.name),
        el('span', { class: 'cm-raid-level' }, raid.extra ? `입장 ${raid.minLevel} · 3개에 세지 않음` : `입장 ${raid.minLevel}`));
    })),
  );
}

/* ───────── 일일 숙제 (prd.md F3 "일일 숙제", data/dailies.js) ───────── */
/** 저장소를 바꾸고 바뀐 값으로 다시 그린다 */
async function saveDaily(change) {
  if (!current) return;
  const { name } = current.character;
  // 다시 그리면 버튼이 새로 만들어지므로, 누르던 버튼에 포커스를 돌려줘 −/+를 키보드로 계속 누를 수 있게
  const focused = document.activeElement?.getAttribute('aria-label');
  current.daily = await change(current.dailyStore, name);
  draw();
  if (focused) [...$('char-modal-body').querySelectorAll('[aria-label]')].find((n) => n.getAttribute('aria-label') === focused)?.focus();
}

/** 1730 이상: 혼돈의 균열 · 가디언 토벌 · 할의 모래시계 / 미만: 쿠르잔 전선 · 가디언 토벌 */
function dailies() {
  const list = dailiesFor(current.character.itemLevel);
  if (!list.length) return el('p', { class: 'cm-note' }, '표시할 일일 숙제가 없어요.');
  return el('div', { class: 'cm-dailies' }, list.map((d) => (d.counter ? counterCard(d) : gaugeCard(d))));
}

/** 휴식 게이지 + "오늘 함" 체크 (매일 06:00에 풀림) */
function gaugeCard(d) {
  const value = current.daily.gauges[d.id] ?? 0;
  const done = isDoneToday(current.daily, d.id);
  const box = el('input', { type: 'checkbox', class: 'raid-check', 'aria-label': `${d.name} 오늘 함` });
  box.checked = done;
  box.addEventListener('change', () => saveDaily((store, name) => store.toggleDone(name, d.id)));
  const step = (delta) => () => saveDaily((store, name) => store.setGauge(name, d.id, value + delta));

  return el('div', { class: `cm-daily${done ? ' done' : ''}` },
    el('label', { class: 'cm-daily-head', title: '체크하면 다음 06:00까지 "오늘 함"' },
      box,
      el('span', { class: 'cm-daily-name' }, d.name),
      el('span', { class: 'cm-daily-tag' }, done ? '오늘 함' : '')),
    el('div', { class: 'cm-gauge', role: 'meter', 'aria-label': `${d.name} 휴식 게이지`, 'aria-valuemin': '0', 'aria-valuemax': String(REST_GAUGE_MAX), 'aria-valuenow': String(value) },
      el('span', { style: `width: ${(value / REST_GAUGE_MAX) * 100}%` })),
    el('div', { class: 'cm-daily-row' },
      el('span', { class: 'cm-daily-label' }, '휴식 게이지'),
      el('div', { class: 'cm-stepper' },
        el('button', { type: 'button', class: 'cm-step', 'aria-label': `${d.name} 휴식 게이지 ${REST_GAUGE_STEP} 줄이기`, disabled: value <= 0, onclick: step(-REST_GAUGE_STEP) }, '−'),
        el('strong', { class: 'cm-gauge-value' }, String(value), el('small', {}, ` / ${REST_GAUGE_MAX}`)),
        el('button', { type: 'button', class: 'cm-step', 'aria-label': `${d.name} 휴식 게이지 ${REST_GAUGE_STEP} 늘리기`, disabled: value >= REST_GAUGE_MAX, onclick: step(REST_GAUGE_STEP) }, '+'))),
  );
}

/** 개수만 적는 칸 (할의 모래시계 → 시련의 모래) */
function counterCard(d) {
  const value = current.daily.counts[d.id] ?? 0;
  const input = el('input', {
    type: 'number', class: 'cm-count-input', min: '0', step: '1', inputmode: 'numeric',
    value: String(value), 'aria-label': `${d.counter.label} 개수`,
  });
  input.addEventListener('change', () => saveDaily((store, name) => store.setCount(name, d.id, input.value)));
  const step = (delta) => () => saveDaily((store, name) => store.setCount(name, d.id, value + delta));

  return el('div', { class: 'cm-daily counter' },
    el('div', { class: 'cm-daily-head' }, el('span', { class: 'cm-daily-name' }, d.name)),
    el('div', { class: 'cm-daily-row' },
      el('span', { class: 'cm-daily-label' }, d.counter.label),
      el('div', { class: 'cm-stepper' },
        el('button', { type: 'button', class: 'cm-step', 'aria-label': `${d.counter.label} 1개 줄이기`, disabled: value <= 0, onclick: step(-1) }, '−'),
        input,
        el('button', { type: 'button', class: 'cm-step', 'aria-label': `${d.counter.label} 1개 늘리기`, onclick: step(1) }, '+'))),
  );
}

/** data/raids.js의 레이드를 입장 레벨 순으로: 들어갈 수 있으면 ✓, 아니면 아이템 레벨이 얼마나 모자란지 */
function ladder(itemLevel) {
  const level = itemLevel ?? 0;
  const sorted = RAIDS.map((r, i) => ({ r, i })).sort((a, b) => a.r.minLevel - b.r.minLevel || a.i - b.i).map(({ r }) => r);
  return el('ol', { class: 'cm-ladder' }, sorted.map((raid) => {
    const ok = level >= raid.minLevel;
    return el('li', { class: ok ? 'ok' : 'need' },
      el('span', { class: 'cm-ladder-mark', 'aria-hidden': 'true' }, ok ? checkIcon() : null),
      el('span', { class: 'cm-ladder-name' }, raid.name),
      el('span', { class: 'cm-ladder-level' }, String(raid.minLevel)),
      el('span', { class: 'cm-ladder-gap' }, ok ? '입장 가능' : `${formatNumber(raid.minLevel - level)} 부족`));
  }));
}

function checkIcon() {
  return svgEl('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M2.5 6.3l2.3 2.3 4.7-5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

export function setupCharacterModal() {
  const dialog = $('char-modal');
  $('char-modal-close').addEventListener('click', () => dialog.close());
  // 어두운 바깥(::backdrop)을 누르면 닫는다 — 모달 상자 안을 누르면 target이 안쪽 요소
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고, 뒤의 원정대 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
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
