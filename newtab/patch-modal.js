// 이번 주 밸패 — 직업 상세 모달 (prd.md F5 "직업 상세 모달", 초안).
// 위젯의 직업 이름을 누르면 그 직업의 이번 패치 변경 내용을 캐릭터 상세 모달과 같은 액자에 보여 준다.
// 데이터는 위젯이 이미 받아 둔 밸패 응답(lib/data.js getPatchJobs)이라 API를 더 부르지 않는다.

import { el, replaceChildren } from '../lib/dom.js';
import { patchLabel } from '../lib/patch-api.js';

const $ = (id) => document.getElementById(id);

// ▲ 버프 · ▼ 너프 · ◆ 조정 — 위젯 배지와 같은 표시 (newtab.js BADGE_KINDS)
const DIRECTIONS = {
  up: { mark: '▲', label: '버프', cls: 'up' },
  down: { mark: '▼', label: '너프', cls: 'down' },
  mixed: { mark: '◆', label: '조정', cls: 'mixed' },
  other: { mark: '◆', label: '조정', cls: 'mixed' },
  note: { mark: '•', label: '안내', cls: 'note' },
};

/** 분류 순서 — 응답에 나온 순서를 지키되 스킬을 맨 앞에 */
const CATEGORY_FIRST = ['스킬'];

/**
 * @param {object} opts
 * @param {string} opts.job        직업 이름
 * @param {object} opts.patch      위젯의 최신 패치 요약 { title, date, ... }
 * @param {object|null} opts.details  getPatchJobs() 결과 { url, jobs }
 * @param {string} [opts.jobIcon]  직업 아이콘 (data:image/)
 * @param {(url: string) => void} opts.openTab
 * @param {string} opts.siteUrl    밸패 사이트 주소
 */
export function openPatchModal(opts) {
  const items = opts.details?.jobs?.[opts.job] || [];
  replaceChildren($('patch-modal-body'),
    el('div', { class: 'pm-main' }, head(opts, items), itemSections(items)),
    el('aside', { class: 'pm-side' }, summary(items, opts)));
  const dialog = $('patch-modal');
  if (!dialog.open) dialog.showModal();
  $('patch-modal-inner').scrollTo({ top: 0 });
  $('patch-modal-close').focus({ preventScroll: true });
}

export function setupPatchModal() {
  const dialog = $('patch-modal');
  $('patch-modal-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고 뒤의 밸패 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
}

/** 왼쪽 위: 직업 아이콘 · "이번 패치" · 직업 이름 · 패치 이름 · 건수 */
function head({ job, patch, jobIcon }, items) {
  const changes = items.filter((i) => i.type === 'change').length;
  return el('section', { class: 'pm-head' },
    el('div', { class: 'cm-class-row' },
      icon(jobIcon),
      el('span', { class: 'cm-class' }, '이번 패치')),
    el('h2', { class: 'cm-name', id: 'patch-modal-name' }, job),
    el('span', { class: 'cm-server', title: patch?.title || '' },
      [patchLabel(patch?.title), patch?.date, `변경 ${changes}건`].filter(Boolean).join(' · ')));
}

function icon(src) {
  if (typeof src !== 'string' || !/^data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+$/.test(src)) return null;
  const node = el('span', { class: 'cm-job-icon', 'aria-hidden': 'true' });
  node.style.setProperty('--job-icon', `url("${src}")`);
  return node;
}

/** 분류(스킬 · 깨달음 · 도약 …)별로 묶어 항목 카드 */
function itemSections(items) {
  if (!items.length) return el('p', { class: 'cm-note' }, '이번 패치에 이 직업의 변경 내용이 없어요.');
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }
  const order = [...groups.keys()].sort((a, b) =>
    (CATEGORY_FIRST.includes(b) ? 1 : 0) - (CATEGORY_FIRST.includes(a) ? 1 : 0));
  return el('div', { class: 'pm-sections' }, order.map((category) => el('section', { class: 'pm-section' },
    el('h3', { class: 'cm-section-title' }, `${category} `, el('span', { class: 'pm-count' }, `${groups.get(category).length}`)),
    el('ul', { class: 'pm-items' }, groups.get(category).map(itemCard)))));
}

/** 항목 한 장: 스킬 아이콘 · 스킬 이름 · 대상 · 방향 · 설명 · 바뀐 수치 · 바뀐 문장 */
function itemCard(item) {
  const dir = DIRECTIONS[item.dir] || DIRECTIONS.mixed;
  const title = item.skill || item.target || item.category;
  const sub = item.skill && item.target ? item.target : '';
  return el('li', { class: `pm-item ${dir.cls}` },
    el('div', { class: 'pm-item-head' },
      itemIcon(item.icon, title),
      el('span', { class: 'pm-item-title' },
        el('strong', {}, title),
        sub && el('span', { class: 'pm-item-target' }, sub)),
      el('span', { class: `badge ${dir.cls}`, title: dir.label }, `${dir.mark} ${dir.label}`)),
    item.desc && el('p', { class: 'pm-item-desc' }, item.desc),
    item.diffs.length > 0 && el('ul', { class: 'pm-diffs' }, item.diffs.map((d) => el('li', { class: d.good ? 'good' : 'bad' },
      d.label && el('span', { class: 'pm-diff-label' }, d.label),
      el('span', { class: 'pm-diff-from' }, d.from || '-'),
      el('span', { class: 'pm-diff-arrow', 'aria-hidden': 'true' }, '→'),
      el('strong', { class: 'pm-diff-to' }, d.to || '-')))),
    (item.before || item.after) && el('details', { class: 'pm-text' },
      el('summary', {}, '바뀐 문장 보기'),
      item.before && el('p', { class: 'pm-before' }, el('span', {}, '변경 전'), item.before),
      item.after && el('p', { class: 'pm-after' }, el('span', {}, '변경 후'), item.after)));
}

function itemIcon(src, title) {
  if (src && /^data:image\//.test(src)) return el('img', { class: 'pm-item-icon', src, alt: '', title });
  return el('span', { class: 'pm-item-icon empty', 'aria-hidden': 'true' }, title.slice(0, 1));
}

/** 오른쪽: 방향별 건수 · 분류별 건수 · 사이트 버튼 */
function summary(items, { details, openTab, siteUrl }) {
  const count = (dirs) => items.filter((i) => dirs.includes(i.dir)).length;
  const kinds = [
    ['up', '버프', count(['up'])],
    ['down', '너프', count(['down'])],
    ['mixed', '조정', count(['mixed', 'other'])],
    ['note', '안내', count(['note'])],
  ];
  const categories = new Map();
  for (const item of items) categories.set(item.category, (categories.get(item.category) || 0) + 1);
  return [
    el('h3', { class: 'cm-section-title' }, '한눈에 보기'),
    el('ul', { class: 'pm-tally' }, kinds.map(([cls, label, n]) => el('li', { class: `pm-tally-item ${cls}${n ? '' : ' zero'}` },
      el('span', { class: 'pm-tally-mark' }, DIRECTIONS[cls].mark),
      el('span', {}, label),
      el('strong', {}, String(n))))),
    el('h3', { class: 'cm-section-title' }, '분류'),
    el('ul', { class: 'pm-cats' }, [...categories].map(([name, n]) => el('li', {}, el('span', {}, name), el('strong', {}, String(n))))),
    el('div', { class: 'pm-links' },
      el('button', { class: 'cm-roster-open', type: 'button', onclick: () => openTab(siteUrl) }, '밸패 사이트 열기 ↗'),
      details?.url && el('button', { class: 'cm-roster-open pm-link-sub', type: 'button', onclick: () => openTab(details.url) }, '공지 원문 ↗')),
  ];
}
