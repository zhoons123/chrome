// 이번 주 밸패 — 직업 상세 모달 (prd.md F5 "직업 상세 모달", 초안).
// 위젯의 직업 이름을 누르면 그 직업의 이번 패치 변경 내용을 캐릭터 상세 모달과 같은 액자에 보여 준다.
// 데이터는 위젯이 이미 받아 둔 밸패 응답(lib/data.js getPatchJobs)이라 API를 더 부르지 않는다.

import { el, replaceChildren } from '../lib/dom.js';
import { patchLabel, isIconSrc } from '../lib/patch-api.js';

const $ = (id) => document.getElementById(id);

// ▲ 버프 · ▼ 너프 · ◆ 조정 · • 안내 — 위젯 배지와 같은 표시 (newtab.js BADGE_KINDS)
const DIRECTIONS = {
  up: { mark: '▲', label: '버프', cls: 'up' },
  down: { mark: '▼', label: '너프', cls: 'down' },
  mixed: { mark: '◆', label: '조정', cls: 'mixed' },
  note: { mark: '•', label: '안내', cls: 'note' },
};
const DIRECTION_ORDER = ['up', 'down', 'mixed', 'note'];
/** 항목의 방향 — 'other'(수치 없이 바뀐 것)도 조정으로 센다 */
const dirOf = (item) => (item.dir === 'other' ? 'mixed' : DIRECTIONS[item.dir] ? item.dir : 'mixed');

/** 분류 순서 — 응답에 나온 순서를 지키되 스킬을 맨 앞에 */
const CATEGORY_FIRST = ['스킬'];

// 지금 연 직업과 고른 거르기 — 한눈에 보기(dir) · 분류(cat) 카드를 누르면 그 항목만 (사용자 결정, 2026-12-06)
let state = null;

/**
 * @param {object} opts
 * @param {string} opts.job        직업 이름
 * @param {object} opts.patch      위젯의 최신 패치 요약 { title, date, id, ... }
 * @param {object|null} opts.details  getPatchJobs() 결과 { patchId, url, jobs }
 * @param {string} [opts.jobIcon]  직업 아이콘 (data:image/)
 * @param {(url: string) => void} opts.openTab
 * @param {string} opts.siteUrl    밸패 사이트 주소
 */
export function openPatchModal(opts) {
  state = { opts, items: opts.details?.jobs?.[opts.job] || [], dir: null, cat: null };
  draw();
  const dialog = $('patch-modal');
  if (!dialog.open) dialog.showModal();
  equalizeCards(); // 닫힌 dialog는 크기가 0이라 연 뒤에 잰다
  // 넓은 창은 카드 칸(.pm-scroll)이, 좁은 창은 본문 전체가 스크롤된다 — 둘 다 맨 위로
  for (const box of [$('patch-modal-body'), $('patch-modal-body').querySelector('.pm-scroll')]) box?.scrollTo({ top: 0 });
  $('patch-modal-close').focus({ preventScroll: true });
}

export function setupPatchModal() {
  const dialog = $('patch-modal');
  $('patch-modal-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고 뒤의 밸패 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  // 창 너비가 바뀌면 카드 폭 · 줄바꿈이 달라지므로 높이를 다시 잰다 (높이 변화로는 다시 재지 않음 — 되먹임 방지)
  let lastWidth = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (!width || width === lastWidth) return;
    lastWidth = width;
    equalizeCards();
  }).observe($('patch-modal-body'));
}

function draw() {
  const { items, dir, cat } = state;
  const shown = items.filter((i) => (!dir || dirOf(i) === dir) && (!cat || i.category === cat));
  // 머리(이번 패치 · 직업 · 패치 날짜)는 고정, 항목 카드만 .pm-scroll 안에서 스크롤 (사용자 결정, 2026-12-07)
  replaceChildren($('patch-modal-body'),
    el('div', { class: 'pm-main' }, head(), el('div', { class: 'pm-scroll' }, itemSections(shown))),
    el('aside', { class: 'pm-side' }, el('div', { class: 'pm-side-top' }, side()), links()));
  if ($('patch-modal').open) equalizeCards();
}

/**
 * 같은 묶음(버프 · 너프 …) 안 카드를 가장 큰 카드 높이에 맞춘다 (사용자 결정, 2026-12-07).
 * min-height로만 맞추므로 "바뀐 문장 보기"를 펼친 카드는 혼자 늘어나고 다른 카드는 그대로.
 * 펼친 카드는 펼친 만큼을 빼고 재서 기준이 커지지 않게 한다.
 */
function equalizeCards() {
  for (const list of $('patch-modal-body').querySelectorAll('.pm-items')) {
    list.style.removeProperty('--pm-card-h');
    let tallest = 0;
    for (const card of list.children) {
      const open = card.querySelector('details[open]');
      const extra = open ? open.offsetHeight - open.querySelector('summary').offsetHeight : 0;
      tallest = Math.max(tallest, card.offsetHeight - extra);
    }
    if (tallest) list.style.setProperty('--pm-card-h', `${tallest}px`);
  }
}

/** 다시 그려도 누르던 카드에 포커스를 돌려줘 키보드로 이어서 고를 수 있게 */
function choose(key, value) {
  state = { ...state, [key]: state[key] === value ? null : value };
  draw();
  $('patch-modal-body').querySelector(`[data-filter="${key}:${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
}

/** 왼쪽 위: 직업 아이콘 · "이번 패치" · 직업 이름 · 패치 이름 · 건수 */
function head() {
  const { job, patch, jobIcon } = state.opts;
  const changes = state.items.filter((i) => i.type === 'change').length;
  return el('section', { class: 'pm-head' },
    // 직업 아이콘은 왼쪽에 크게(두 줄 높이), "이번 패치"는 직업 이름과 같은 왼쪽 선에 (사용자 결정, 2026-12-07)
    el('div', { class: 'pm-title-row' },
      jobIconNode(jobIcon),
      el('span', { class: 'cm-class' }, '이번 패치'),
      el('h2', { class: 'cm-name', id: 'patch-modal-name' }, job)),
    el('span', { class: 'cm-server', title: patch?.title || '' },
      [patchLabel(patch?.title), patch?.date, `변경 ${changes}건`].filter(Boolean).join(' · ')));
}

function jobIconNode(src) {
  if (!isIconSrc(src)) return null;
  const node = el('span', { class: 'cm-job-icon', 'aria-hidden': 'true' });
  node.style.setProperty('--job-icon', `url("${src}")`);
  return node;
}

/** 분류(스킬 · 깨달음 · 도약 …)별로 묶어 항목 카드 */
function itemSections(items) {
  if (!state.items.length) return el('p', { class: 'cm-note' }, '이번 패치에 이 직업의 변경 내용이 없어요.');
  if (!items.length) return el('p', { class: 'cm-note' }, '고른 조건에 맞는 항목이 없어요.');
  const groups = groupByCategory(items);
  return el('div', { class: 'pm-sections' }, [...groups].map(([category, list]) => el('section', { class: 'pm-section' },
    el('h3', { class: 'cm-section-title' }, `${category} `, el('span', { class: 'pm-count' }, `${list.length}`)),
    directionColumns(list))));
}

/** 한 분류 안에서 버프 · 너프 · 조정 · 안내끼리 가로 줄로 — 묶음 맨 위에 작은 제목, 묶음은 위아래 (사용자 결정, 2026-12-07) */
function directionColumns(list) {
  return el('div', { class: 'pm-dir-cols' }, DIRECTION_ORDER.map((key) => {
    const cards = list.filter((i) => dirOf(i) === key);
    if (!cards.length) return null;
    const d = DIRECTIONS[key];
    return el('div', { class: `pm-dir-col ${d.cls}` },
      el('h4', { class: 'pm-dir-title' }, el('span', { class: 'pm-dir-mark' }, d.mark), `${d.label} `, el('span', { class: 'pm-count' }, String(cards.length))),
      el('ul', { class: 'pm-items' }, cards.map(itemCard)));
  }));
}

function groupByCategory(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }
  return new Map([...groups].sort(([a], [b]) =>
    (CATEGORY_FIRST.includes(b) ? 1 : 0) - (CATEGORY_FIRST.includes(a) ? 1 : 0)));
}

/** 항목 한 장(아이콘 없음): 스킬 이름 · 대상 · 방향 · 설명 · 바뀐 수치 · 바뀐 문장 */
function itemCard(item) {
  const dir = DIRECTIONS[dirOf(item)];
  const title = item.skill || item.target || item.category;
  const sub = item.skill && item.target ? item.target : '';
  return el('li', { class: `pm-item ${dir.cls}` },
    el('div', { class: 'pm-item-head' },
      el('span', { class: 'pm-item-title' },
        el('strong', {}, title),
        sub && el('span', { class: 'pm-item-target' }, sub)),
      el('span', { class: `badge ${dir.cls}`, title: dir.label }, `${dir.mark} ${dir.label}`)),
    // 설명 · 수치는 한 칸에 묶어 카드 높이가 늘어난 만큼 가운데로 (제목은 위, "바뀐 문장 보기"는 아래 고정)
    el('div', { class: 'pm-item-body' },
      item.desc && el('p', { class: 'pm-item-desc' }, item.desc),
      item.diffs.length > 0 && el('ul', { class: 'pm-diffs' }, item.diffs.map((d) => el('li', { class: d.good ? 'good' : 'bad' },
        d.label && el('span', { class: 'pm-diff-label' }, d.label),
        el('span', { class: 'pm-diff-from' }, d.from || '-'),
        el('span', { class: 'pm-diff-arrow', 'aria-hidden': 'true' }, '→'),
        el('strong', { class: 'pm-diff-to' }, d.to || '-'))))),
    (item.before || item.after) && el('details', { class: 'pm-text' },
      el('summary', {}, '바뀐 문장 보기'),
      item.before && el('p', { class: 'pm-before' }, el('span', {}, '변경 전'), item.before),
      item.after && el('p', { class: 'pm-after' }, el('span', {}, '변경 후'), item.after)));
}

/** 오른쪽: 한눈에 보기 카드 · 분류 카드(누르면 그 항목만) · 사이트 버튼 */
function side() {
  const { items, dir, cat } = state;
  const dirCount = (key) => items.filter((i) => dirOf(i) === key).length;
  const categories = [...groupByCategory(items)].map(([name, list]) => [name, list.length]);
  return [
    el('h3', { class: 'cm-section-title' }, '한눈에 보기'),
    el('div', { class: 'pm-filter-list' }, DIRECTION_ORDER.map((key) => filterCard({
      key: 'dir', value: key, active: dir === key, count: dirCount(key),
      cls: `pm-tally-item ${DIRECTIONS[key].cls}`,
      label: [el('span', { class: 'pm-tally-mark' }, DIRECTIONS[key].mark), el('span', {}, DIRECTIONS[key].label)],
    }))),
    el('h3', { class: 'cm-section-title' }, '분류'),
    el('div', { class: 'pm-filter-list' }, categories.map(([name, n]) => filterCard({
      key: 'cat', value: name, active: cat === name, count: n,
      cls: 'pm-tally-item pm-cat', label: [el('span', {}, name)],
    }))),
    (dir || cat) && el('button', { class: 'pm-filter-clear', type: 'button', onclick: () => { state = { ...state, dir: null, cat: null }; draw(); } }, '전체 보기'),
  ];
}

/** 오른쪽 맨 아래: 밸패 사이트 열기 · 공지 원문 (사용자 결정, 2026-12-07 — 하단에) */
function links() {
  const { opts } = state;
  return el('div', { class: 'pm-links' },
    el('button', { class: 'cm-roster-open', type: 'button', onclick: () => opts.openTab(jobPageUrl()) }, '밸패 사이트 열기 ↗'),
    opts.details?.url && el('button', { class: 'cm-roster-open pm-link-sub', type: 'button', onclick: () => opts.openTab(opts.details.url) }, '공지 원문 ↗'));
}

function filterCard({ key, value, active, count, cls, label }) {
  return el('button', {
    class: `${cls}${active ? ' active' : ''}${count ? '' : ' zero'}`,
    type: 'button',
    'aria-pressed': active ? 'true' : 'false',
    disabled: count === 0 && !active,
    'data-filter': `${key}:${value}`,
    title: active ? '다시 누르면 전체' : '이 항목만 보기',
    onclick: () => choose(key, value),
  }, ...label, el('strong', {}, String(count)));
}

/** 그 직업 페이지 — 밸패 사이트가 job 값을 읽어 그 직업을 바로 연다 (docs/apps-script-job-link.md) */
function jobPageUrl() {
  const { siteUrl, job, details, patch } = state.opts;
  const params = new URLSearchParams();
  const patchId = details?.patchId || patch?.id;
  if (patchId) params.set('patch', patchId);
  params.set('job', job);
  return `${siteUrl}?${params}`;
}
