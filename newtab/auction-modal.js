// 경매장 검색 모달 (prd.md F17). 거래소 상세 모달(market-modal.js)과 같은 액자 · 닫기.
// 오른쪽(좁게) = 검색 조건(분류 · 등급 · 티어 · 품질 · 직업 · 이름 · 상세 옵션) + 관심 조건 목록,
// 왼쪽(넓게) = 지금 매물 목록(한 페이지 10개, ‹ › 페이지, 정렬) · 새로고침 · 별(관심 조건 저장) · 금액 알림 설정.
// 매물은 저장하지 않는다 — 열 때 · 찾을 때 받는다. 저장 · 검색은 패널(auction-view.js)이 넘겨준 actions로만.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { AUCTION_SORTS, MAX_ETC_ROWS, cleanQuery, queryKey, queryLabel, isAuctionReached } from '../lib/auction.js';
import { formatGold, squashName } from '../lib/market.js';
import { errorMessage } from '../lib/loa-api.js';

const $ = (id) => document.getElementById(id);
const SPIN_TURN_MS = 800;   // 새로고침 아이콘 한 바퀴 (거래소 모달과 같은 CSS)
const MIN_SPIN_TURNS = 2;

// { query, sort, page, result: { total, items } | null, picked, loading, error, watch, data, demo }
// picked: 목록에서 눌러 고른 매물 — 별 · 금액 알림은 이 매물의 이름으로 (사용자 결정, 2026-12-14)
let state = null;
let actions = null;   // { options, search, save, remove, setTarget }
let options = null;   // 검색 조건 코드 (분류 · 등급 · 옵션 …)
let formBox = null;   // 오른쪽 검색 조건 — 열 때 한 번 만들어 다시 그릴 때마다 옮겨 붙인다 (입력한 값이 남게)
let message = '';
let spinStart = 0;
let spinning = false; // 새로고침 버튼으로 찾는 중 (아이콘이 돎)
let saving = false;   // 별을 누르고 이름을 확인 · 저장하는 중 (두 번 눌러 두 번 저장되지 않게)
const TOAST_MS = 2000;
let toastTimer = 0;
let runId = 0;        // 늦게 온 이전 검색 결과가 새 결과를 덮지 않게

/* ───────── 열기 · 닫기 ───────── */
export async function openAuctionModal({ watch, data, demo, query = {}, actions: acts }) {
  actions = acts;
  state = { query: cleanQuery(query), sort: 'BUY_PRICE', page: 1, result: null, picked: null, loading: false, error: null, watch, data, demo };
  message = '';
  const dialog = $('auction-modal');
  if (!dialog.open) dialog.showModal();
  formBox = el('div', { class: 'am-form-box' }, el('p', { class: 'am-note' }, '검색 조건을 불러오는 중…'));
  draw();
  $('auction-modal-close').focus({ preventScroll: true });
  try {
    options = await actions.options();
  } catch (err) {
    options = null;
    replaceChildren(formBox, el('p', { class: 'am-note error' }, err.message || errorMessage(err)));
    return;
  }
  formBox = buildForm(state.query);
  draw();
  // 빈 조건으로 열면 바로 찾지 않는다 (전체 매물은 너무 넓어서) — 저장한 조건으로 열었을 때만
  if (Object.keys(state.query).length) search(1);
}

/** 패널이 목록 · 가장 싼 값을 다시 받았을 때 — 열려 있으면 오른쪽 목록 · 별 상태만 바꾼다 */
export function updateAuctionModal({ watch, data, demo }) {
  if (!$('auction-modal').open || !state) return;
  if (watch === state.watch && data === state.data && demo === state.demo) return;
  Object.assign(state, { watch, data, demo });
  draw();
}

export function setupAuctionModal() {
  const dialog = $('auction-modal');
  $('auction-modal-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고 뒤의 경매장 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  dialog.addEventListener('close', () => { state = null; runId += 1; hideToast(); });
  $('auction-toast').addEventListener('click', hideToast);
}

/** 문구창 — 모달(top layer) 안에 있어야 가려지지 않는다. 누르거나 2초 뒤 사라짐 (메모 삭제 알림과 같은 모양) */
function showToast() {
  const toast = $('auction-toast');
  clearTimeout(toastTimer);
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('show'));
  toastTimer = setTimeout(hideToast, TOAST_MS);
}
function hideToast() {
  const toast = $('auction-toast');
  clearTimeout(toastTimer);
  toast.classList.remove('show');
  toastTimer = setTimeout(() => { toast.hidden = true; }, 250);
}

/* ───────── 검색 ───────── */
const findSaved = (query) => state.watch.find((w) => queryKey(w.query) === queryKey(query)) || null;
const withName = (itemName) => cleanQuery({ ...state.query, itemName });

/** 별 · 금액 알림이 가리키는 조건: 고른 매물이 있으면 그 이름, 없으면 지금 조건 (다 적지 않았어도 결과 이름이 하나면 그 이름) */
function starQuery() {
  if (state.picked) return withName(state.picked.name);
  if (findSaved(state.query)) return state.query;
  const name = knownName();
  return name ? withName(name) : state.query;
}
const savedOf = () => findSaved(starQuery());

/** 지금 받은 결과만으로 알 수 있는 풀네임 — 검색어를 적었을 때만 (분류 · 옵션만 고른 조건은 이름 없이 저장하는 것이라) */
function knownName() {
  const typed = squashName(state.query.itemName);
  const { items = [], total = 0 } = state.result || {};
  if (!typed || state.loading || !items.length) return null;
  const names = [...new Set(items.map((it) => it.name))];
  const exact = names.find((n) => squashName(n) === typed); // 이름을 다 적었으면 고를 것이 없다
  return exact || (names.length === 1 && total <= items.length ? names[0] : null);
}

async function search(page = 1, { spin = false } = {}) {
  const id = (runId += 1);
  state.page = page;
  state.loading = true;
  state.error = null;
  state.picked = null; // 새 목록에는 그 매물이 없을 수 있다
  if (spin) { spinStart = Date.now(); spinning = true; }
  draw();
  let result = null;
  let error = null;
  try {
    result = await actions.search({ ...state.query, sort: state.sort, sortCondition: sortOf(state.sort).condition }, page);
  } catch (err) {
    error = err;
  }
  if (spin) { await finishSpin(); spinning = false; }
  if (!state || id !== runId) return;
  Object.assign(state, { loading: false, error, result: result ?? state.result });
  if (error) state.result = null;
  draw();
}

const sortOf = (id) => AUCTION_SORTS.find((s) => s.id === id) || AUCTION_SORTS[0];

/** 빨리 끝나도 적어도 2바퀴, 바퀴가 끝나는 자리까지 (거래소 모달과 같은 규칙) */
function finishSpin() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  const elapsed = Date.now() - spinStart;
  const turns = Math.max(MIN_SPIN_TURNS, Math.ceil(elapsed / SPIN_TURN_MS));
  return new Promise((r) => setTimeout(r, turns * SPIN_TURN_MS - elapsed));
}

/* ───────── 그리기 ───────── */
function draw() {
  if (!state) return;
  const keep = $('auction-modal-body').querySelector('.am-results')?.scrollTop ?? 0;
  replaceChildren($('auction-modal-body'),
    el('section', { class: 'mm-main am-main' }, mainPart()),
    el('aside', { class: 'mm-side am-side' },
      // 초기화는 "검색 조건" 제목 줄 오른쪽, 모양 · 색은 찾기 버튼과 같은 mk-btn primary (사용자 결정, 2026-12-11)
      el('div', { class: 'am-side-head' },
        el('h3', { class: 'mm-side-title' }, '검색 조건'),
        options && el('button', { class: 'mk-btn primary am-reset', type: 'button', title: '검색 조건을 모두 비움', onclick: resetForm }, '초기화')),
      formBox,
      el('h3', { class: 'mm-side-title' }, '관심 조건', el('small', {}, `${state.watch.length}`)),
      savedList()));
  const list = $('auction-modal-body').querySelector('.am-results');
  if (list) list.scrollTop = keep;
}

function mainPart() {
  const saved = savedOf();
  const total = state.result?.total ?? null;
  return [
    el('header', { class: 'mm-head' },
      el('div', { class: 'mm-title-box' },
        el('span', { class: 'mm-eyebrow' }, '경매장'),
        el('div', { class: 'mm-name-row' },
          el('h2', { class: 'mm-title am-title', id: 'auction-modal-title' }, queryLabel(state.query, options)),
          total != null && el('span', { class: 'am-count' }, `매물 ${total.toLocaleString('ko-KR')}개`))),
      tools(saved)),
    message && el('p', { class: 'mm-message', role: 'alert' }, message),
    state.demo && el('p', { class: 'mm-demo' }, '체험 모드 — 샘플 매물이에요. 관심 조건 · 알림을 바꿔 볼 수 있지만 저장하지 않고 알림도 보내지 않아요.'),
    el('div', { class: 'am-bar' }, sortSelect(), alertCard(saved)),
    resultsPart(),
  ];
}

function tools(saved) {
  const busy = spinning;
  const canSave = true; // 전체 분류 · 빈 조건(전체 매물)도 저장할 수 있다
  return el('div', { class: 'mm-tools' },
    el('button', {
      class: `mm-tool mm-refresh${busy ? ' spinning' : ''}`, type: 'button', title: '매물 새로고침', 'aria-label': '매물 새로고침',
      'aria-busy': String(Boolean(busy)), disabled: busy || !canSave,
      style: busy ? `--spin-delay: ${-(Date.now() - spinStart)}ms` : null,
      onclick: () => search(state.page, { spin: true }),
    }, refreshIcon()),
    el('button', {
      class: `mm-tool mm-star${saved ? ' on' : ''}`, type: 'button', 'aria-pressed': String(Boolean(saved)),
      disabled: !canSave || saving || (state.loading && !saved), // 찾는 중에는 이름이 하나뿐인지 아직 모른다
      title: saved ? '관심 조건에서 빼기' : '관심 조건으로 저장',
      'aria-label': saved ? '관심 조건 저장 취소' : '관심 조건으로 저장',
      onclick: () => toggleSave(saved),
    }, starIcon(Boolean(saved))));
}

async function toggleSave(saved) {
  if (saving) return;
  message = '';
  try {
    if (saved) await actions.remove(saved.id);
    else await saveCondition();
  } catch (err) {
    message = err.message || '바꾸지 못했어요. 잠시 뒤 다시 해 주세요.';
  }
  saving = false;
  if (!state) return; // 저장하는 동안 모달을 닫음
  draw();
  $('auction-modal-body').querySelector('.mm-star')?.focus({ preventScroll: true });
}

async function saveCondition() {
  const id = runId;
  const typed = state.query.itemName;
  let query = starQuery();
  saving = true;
  if (typed && !state.picked && !knownName() && state.result?.items.length) {
    const name = await onlyName();
    if (!state || id !== runId) return; // 확인하는 동안 다른 것을 찾음
    if (!name) {
      showToast();
      return;
    }
    query = withName(name);
  }
  await actions.save({ query, label: queryLabel(query, options) });
  if (!state || id !== runId || state.picked) return; // 고른 매물을 저장했으면 목록은 그대로 — 이어서 다른 매물도 고를 수 있게
  state.query = query;
  const input = formBox.querySelector('.am-name');
  if (input && query.itemName && input.value.trim() === typed) input.value = query.itemName;
}

/** 여러 페이지면 뒤 페이지에 다른 이름이 있을 수 있다 — 이 이름으로 찾은 매물 수가 같으면 모두 그 이름 (API 한 번) */
async function onlyName() {
  const { items, total } = state.result;
  const name = items[0].name;
  if (items.some((it) => it.name !== name)) return null;
  const res = await actions.search({ ...withName(name), sort: state.sort, sortCondition: sortOf(state.sort).condition }, 1);
  return res.total === total ? name : null;
}

function sortSelect() {
  const select = el('select', { class: 'mk-select am-sort', 'aria-label': '정렬' },
    AUCTION_SORTS.map((s) => el('option', { value: s.id }, s.label)));
  select.value = state.sort;
  select.addEventListener('change', () => {
    state.sort = select.value;
    if (state.result) search(1);
  });
  return el('label', { class: 'am-sort-box' }, el('span', {}, '정렬'), select);
}

/** 금액 알림 설정: 즉시 구매가 N골드 이하 매물이 나오면 (관심 조건으로 저장한 것만) */
function alertCard(saved) {
  const lowest = saved ? state.data?.[saved.id]?.lowest ?? null : null;
  const reached = saved && isAuctionReached(saved.target, lowest);
  const head = el('div', { class: 'mm-alert-head' },
    el('span', { class: 'mm-alert-title' }, '금액 알림 설정'),
    state.picked && el('span', { class: 'am-alert-name', title: state.picked.name }, state.picked.name),
    saved?.target && el('span', { class: `mm-alert-state${reached ? ' reached' : ''}` },
      `${reached ? '목표 도달' : '설정됨'} · ${formatGold(saved.target.price)} 골드 이하`));
  if (!saved) return el('div', { class: 'mm-alert off am-alert' }, head, el('p', { class: 'mm-alert-off' }, '별을 눌러 조건을 저장하면 금액 알림을 정할 수 있어요.'));
  const input = el('input', {
    class: 'mk-input', type: 'number', min: '0', step: '1', inputmode: 'numeric', id: 'am-alert-price',
    placeholder: '골드', 'aria-label': '알림 받을 즉시 구매가', value: saved.target ? String(saved.target.price) : '',
  });
  const save = async (target) => {
    try {
      await actions.setTarget(saved.id, target);
    } catch (err) {
      message = err.message || '저장하지 못했어요.';
    }
    draw();
    $('am-alert-price')?.focus({ preventScroll: true });
  };
  const form = el('form', { class: 'mm-alert am-alert' },
    head,
    el('div', { class: 'am-alert-row' },
      input,
      el('span', { class: 'am-alert-dir' }, '이하 즉시 구매가'),
      el('button', { class: 'mk-btn primary', type: 'submit' }, '저장'),
      saved.target && el('button', { class: 'mk-btn primary', type: 'button', onclick: () => save(null) }, '알림 끄기')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const price = Number(input.value);
    if (!Number.isFinite(price) || price <= 0) {
      input.focus();
      return;
    }
    save({ price });
  });
  return form;
}

function resultsPart() {
  if (!options && !state.result) return el('div', { class: 'am-results' });
  if (state.error) {
    return el('div', { class: 'am-results' }, el('p', { class: 'am-empty error' }, state.error.message || errorMessage(state.error)));
  }
  if (!state.result) {
    return el('div', { class: 'am-results' },
      el('p', { class: 'am-empty' }, state.loading ? '찾는 중…' : '오른쪽에서 조건을 정하고 찾기를 눌러 보세요.'));
  }
  const { items, total } = state.result;
  // 전체 분류를 분류마다 합친 결과는 한 페이지에 10개보다 많을 수 있어 페이지 수를 따로 받는다
  const pages = Math.max(1, state.result.pages ?? Math.ceil(total / 10));
  return [
    el('ol', {
      class: `am-results${state.loading ? ' loading' : ''}`, 'aria-busy': String(state.loading),
      role: items.length ? 'listbox' : null, 'aria-label': '매물',
    },
      items.length ? items.map(itemCard) : el('li', { class: 'am-empty' }, '조건에 맞는 매물이 없어요.')),
    pages > 1 && el('nav', { class: 'am-pager', 'aria-label': '매물 페이지' },
      el('button', { class: 'am-page-btn', type: 'button', disabled: state.page <= 1 || state.loading, 'aria-label': '이전 페이지', onclick: () => search(state.page - 1) }, '‹'),
      el('span', { class: 'am-page' }, `${state.page} / ${pages.toLocaleString('ko-KR')}`),
      el('button', { class: 'am-page-btn', type: 'button', disabled: state.page >= pages || state.loading, 'aria-label': '다음 페이지', onclick: () => search(state.page + 1) }, '›')),
  ];
}

/** 매물 고르기 — 한 번 더 누르면 풀림 */
function pick(it, focus = false) {
  if (state.loading) return;
  const index = state.result.items.indexOf(it);
  state.picked = state.picked === it ? null : it;
  message = '';
  draw();
  if (focus) $('auction-modal-body').querySelectorAll('.am-item')[index]?.focus({ preventScroll: true });
}

/** 매물 카드: 아이콘 · 이름(등급 색) · 품질 · 티어 · 옵션 · 즉시 구매가 · 입찰가 · 남은 시간 · 거래 가능 횟수 */
function itemCard(it) {
  const facts = [it.tier && `${it.tier}티어`, it.tradeAllow != null && `거래 ${it.tradeAllow}회`, it.upgrade && `+${it.upgrade}`].filter(Boolean);
  const on = state.picked === it;
  return el('li', {
    class: `am-item${on ? ' picked' : ''}`, dataset: { grade: it.grade },
    role: 'option', tabindex: '0', 'aria-selected': String(on), title: '누르면 이 아이템을 골라요 — 별을 누르면 이 이름으로 저장',
    onclick: () => pick(it),
    onkeydown: (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      pick(it, true);
    },
  },
    el('span', { class: 'am-icon' },
      /^https:\/\//.test(it.icon) ? el('img', { src: it.icon, alt: '', loading: 'lazy' }) : el('span', {}, it.name.slice(0, 1))),
    el('div', { class: 'am-item-main' },
      el('strong', { class: 'am-item-name', title: it.name }, it.name),
      el('span', { class: 'am-item-sub' },
        [it.grade, ...facts].join(' · '),
        it.quality != null && el('span', { class: 'am-quality', style: `--q: ${it.quality}` }, `품질 ${it.quality}`)),
      it.options.length > 0 && el('ul', { class: 'am-opts' }, it.options.slice(0, 6).map((o) =>
        el('li', { class: o.penalty ? 'penalty' : '' }, optionText(o))))),
    el('div', { class: 'am-item-price' },
      el('span', { class: 'am-label' }, '즉시 구매가'),
      it.buyPrice ? el('strong', { class: 'am-buy' }, formatGold(it.buyPrice), el('small', {}, ' 골드')) : el('strong', { class: 'am-buy none' }, '입찰만'),
      el('span', { class: 'am-bid' }, `입찰가 ${it.bidPrice ? formatGold(it.bidPrice) : '-'}`),
      el('span', { class: 'am-left' }, timeLeft(it.endsAt))));
}

function optionText(o) {
  const v = o.value == null ? '' : ` ${Number(o.value).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}${o.percent ? '%' : ''}`;
  if (o.type.startsWith('GEM_')) {
    const kind = o.type === 'GEM_SKILL_COOLDOWN_REDUCTION' ? '재사용 대기시간 감소' : o.type === 'GEM_SKILL_SUPPORT' ? '지원 효과' : '피해 증가';
    return `${o.className ? `[${o.className}] ` : ''}${o.name} ${kind}${v}`;
  }
  return `${o.name}${o.tripod ? ` ${o.tripod}` : ''}${v}`;
}

function timeLeft(endsAt) {
  if (!endsAt) return '';
  const min = Math.max(0, Math.round((endsAt - Date.now()) / 60000));
  if (min < 60) return `${min}분 남음`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}시간 ${min % 60}분 남음` : `${Math.floor(h / 24)}일 ${h % 24}시간 남음`;
}

/** 오른쪽 아래 관심 조건 목록 — 누르면 그 조건을 채우고 바로 찾는다 */
function savedList() {
  if (!state.watch.length) return el('p', { class: 'am-note' }, '별을 눌러 자주 보는 조건을 저장해 두세요.');
  const key = queryKey(starQuery());
  return el('ul', { class: 'mm-picks am-picks' }, state.watch.map((w) => {
    const on = queryKey(w.query) === key;
    const lowest = state.data?.[w.id]?.lowest ?? null;
    return el('li', {},
      el('button', {
        class: `mm-pick am-pick${on ? ' on' : ''}${isAuctionReached(w.target, lowest) ? ' reached' : ''}`, type: 'button', 'aria-pressed': String(on),
        onclick: () => {
          state.query = cleanQuery(w.query);
          formBox = options ? buildForm(state.query) : formBox;
          message = '';
          search(1);
        },
      },
        el('strong', { class: 'mm-pick-name', title: w.label }, w.label),
        el('span', { class: 'mm-pick-price' }, el('strong', {}, lowest != null ? formatGold(lowest) : '-'))));
  }));
}

/* ───────── 검색 조건 폼 ───────── */
function selectOf(label, values, current, { blank = '전체', cls = '' } = {}) {
  const s = el('select', { class: `mk-select ${cls}`, 'aria-label': label },
    el('option', { value: '' }, blank),
    values.map(([v, t]) => el('option', { value: String(v) }, t)));
  s.value = current == null ? '' : String(current);
  return s;
}

function buildForm(query) {
  const q = cleanQuery(query);
  const cats = options.categories.flatMap((c) => [[c.code, c.name], ...c.subs.map((x) => [x.code, `· ${x.name}`])]);
  const category = selectOf('분류', cats, q.categoryCode, { blank: '전체 분류' });
  const grade = selectOf('등급', options.grades.map((g) => [g, g]), q.grade, { blank: '모든 등급' });
  const tier = selectOf('티어', options.tiers.map((t) => [t, `${t}티어`]), q.tier, { blank: '모든 티어' });
  const quality = selectOf('품질', options.qualities.filter((n) => n > 0).map((n) => [n, `품질 ${n} 이상`]), q.quality, { blank: '모든 품질' });
  const cls = selectOf('직업', options.classes.map((c) => [c, c]), q.className, { blank: '모든 직업' });
  const name = el('input', { class: 'mk-input am-name', type: 'search', placeholder: '품목 이름 (예: 겁화)', 'aria-label': '품목 이름', spellcheck: 'false', value: q.itemName || '' });
  const etcBox = el('div', { class: 'am-etc' });
  const addBtn = el('button', { class: 'link-chip am-etc-add', type: 'button' }, '+ 옵션');
  const rows = [];

  const syncAdd = () => { addBtn.hidden = rows.length >= MAX_ETC_ROWS || !options.etc.length; };
  const addRow = (e = {}) => {
    const row = etcRow(e, () => {
      rows.splice(rows.indexOf(row), 1);
      row.node.remove();
      syncAdd();
    });
    rows.push(row);
    etcBox.append(row.node);
    syncAdd();
  };
  (q.etc || []).forEach(addRow);
  addBtn.addEventListener('click', () => { addRow(); rows.at(-1)?.node.querySelector('select')?.focus(); });
  syncAdd();

  const form = el('form', { class: 'am-form', autocomplete: 'off' },
    el('div', { class: 'am-grid' }, category, grade, tier, quality, cls),
    name,
    el('div', { class: 'am-etc-head' }, el('span', {}, '상세 옵션'), addBtn),
    etcBox,
    el('div', { class: 'am-form-btns' },
      el('button', { class: 'mk-btn primary', type: 'submit' }, '찾기')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    state.query = cleanQuery({
      categoryCode: category.value, grade: grade.value, tier: tier.value, quality: quality.value, className: cls.value,
      itemName: name.value, etc: rows.map((r) => r.value()),
    });
    message = '';
    search(1);
  });
  return el('div', { class: 'am-form-box' }, form);
}

/** 검색 조건을 모두 비우고 매물 목록도 처음 안내로 */
function resetForm() {
  runId += 1; // 찾는 중이던 결과가 늦게 와도 덮지 않게
  formBox = buildForm({});
  Object.assign(state, { query: {}, result: null, picked: null, error: null, loading: false, page: 1 });
  message = '';
  draw();
  formBox.querySelector('select')?.focus({ preventScroll: true });
}

/** 상세 옵션 한 줄: 옵션 종류 → 옵션 → 최소 ~ 최대 (값 목록이 있으면 고르고, 없으면 숫자) */
function etcRow(e, onRemove) {
  const group = selectOf('옵션 종류', options.etc.map((g) => [g.value, g.text]), e.first, { blank: '옵션 종류' });
  const sub = el('select', { class: 'mk-select', 'aria-label': '옵션' });
  const range = el('div', { class: 'am-range' });
  let min = null;
  let max = null;
  const groupOf = () => options.etc.find((g) => String(g.value) === group.value);
  const subOf = () => groupOf()?.subs.find((x) => String(x.value) === sub.value);
  const fillRange = (minV, maxV) => {
    const values = subOf()?.values || [];
    const make = (label, v) => (values.length
      ? selectOf(label, values.map((x) => [x.value, x.display || x.value]), v, { blank: label })
      : el('input', { class: 'mk-input', type: 'number', placeholder: label, 'aria-label': label, value: v ?? '' }));
    min = make('최소', minV);
    max = make('최대', maxV);
    replaceChildren(range, min, el('span', { class: 'am-tilde' }, '~'), max);
  };
  const fillSub = (subV) => {
    const subs = groupOf()?.subs || [];
    replaceChildren(sub, el('option', { value: '' }, '옵션'), subs.map((x) => el('option', { value: String(x.value) }, x.text)));
    sub.value = subV == null ? '' : String(subV);
    sub.disabled = !subs.length;
  };
  group.addEventListener('change', () => { fillSub(null); fillRange(null, null); });
  sub.addEventListener('change', () => fillRange(null, null));
  fillSub(e.second);
  fillRange(e.min, e.max);
  const node = el('div', { class: 'am-etc-row' },
    group, sub, range,
    el('button', { class: 'mk-icon am-etc-del', type: 'button', title: '옵션 빼기', 'aria-label': '옵션 빼기', onclick: onRemove }, '×'));
  return { node, value: () => ({ first: group.value, second: sub.value, min: min.value, max: max.value }) };
}

/* ───────── 아이콘 (거래소 모달과 같은 그림) ───────── */
function refreshIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66' }),
    svgEl('path', { d: 'M20 4v5h-5' }));
}

function starIcon(filled) {
  return svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' },
    svgEl('path', { d: 'M12 3.4l2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 16.92l-5.3 2.79 1.01-5.9-4.29-4.18 5.93-.86z' }));
}
