// 거래소 시세 패널 (prd.md F11): 관심 품목 목록 · 작은 시세 그래프 · 목표가 · "+ 품목" 검색
//
// 데이터는 store를 거쳐서만 읽고 쓴다 — API 키가 있으면 lib/market.js(MARKET_STORE),
// 없으면 lib/demo.js의 저장하지 않는 체험 저장소. 목표가 알림은 서비스 워커만 보낸다.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { KEYS, getApiKey } from '../lib/storage.js';
import { MARKET_STORE, MAX_WATCH, isReached, changeRate, formatGold, rateLabel, chartStats } from '../lib/market.js';
import { createDemoMarketStore } from '../lib/demo.js';
import { errorMessage } from '../lib/loa-api.js';
import { formatAgo } from '../lib/time.js';
import { openMarketModal, updateMarketModal, setupMarketModal } from './market-modal.js';
import { sparkline } from './market-spark.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_ERRORS = new Set(['NO_KEY', 'UNAUTHORIZED']);

let store = MARKET_STORE;
let demoStore = null;      // 새 탭 하나에서는 같은 체험 상태를 유지
let watch = [];
let quotes = null;         // { savedAt, data: { id: quote } }
let editingId = null;      // 목표가를 고치고 있는 품목
let lastError = null;
let categoriesLoaded = false;

/* ───────── 그리기 ───────── */
function notice(message, { error = false, withSettings = false } = {}) {
  return el('p', { class: error ? 'notice error' : 'notice' },
    message,
    withSettings && el('button', { class: 'link-btn', type: 'button', onclick: () => chrome.runtime.openOptionsPage() }, '설정 열기'));
}

function demoBand() {
  return el('div', { class: 'demo-notice' },
    el('span', { class: 'demo-tag' }, '체험 모드'),
    el('span', { class: 'demo-text' }, '샘플 시세예요. 바꾼 내용은 저장되지 않고 알림도 보내지 않아요.'),
    el('button', { class: 'link-btn', type: 'button', onclick: () => chrome.runtime.openOptionsPage() }, 'API 키 넣기'));
}

function draw() {
  const data = quotes?.data || {};
  updateMarketModal({ watch, data, demo: store.demo });
  $('market-meta').textContent = store.demo
    ? '체험'
    // 품목 개수("n개")는 쓰지 않는다 — 갱신 시각만 (사용자 결정, 2026-12-07)
    : quotes?.savedAt && watch.length ? `${formatAgo(quotes.savedAt)} 갱신` : `${watch.length} / ${MAX_WATCH}`;
  $('market-add').disabled = watch.length >= MAX_WATCH;
  $('market-add').title = watch.length >= MAX_WATCH ? `관심 품목은 ${MAX_WATCH}개까지예요` : '이름으로 찾아 관심 품목에 추가';

  const errorBox = lastError && notice(lastError.message || errorMessage(lastError),
    { error: true, withSettings: SETTINGS_ERRORS.has(lastError.code) });

  if (!watch.length) {
    replaceChildren($('market-body'), store.demo && demoBand(), errorBox,
      el('p', { class: 'notice mk-empty' }, '품목을 추가해 보세요. 아래 "+ 품목"으로 재련 재료 · 각인서 등을 찾을 수 있어요.'));
    return;
  }

  const list = el('ul', { class: 'mk-list' }, watch.map((w) => row(w, data[w.id])));
  replaceChildren($('market-body'), store.demo && demoBand(), errorBox, list);
}

function row(item, quote) {
  const price = quote?.currentMinPrice ?? null;
  const reached = isReached(item.target, price);
  const rate = rateLabel(changeRate(quote));
  const sub = [item.bundleCount > 1 && `${item.bundleCount}개 단위`, item.grade].filter(Boolean).join(' · ');

  // 카드를 누르면 시세 상세 모달 (prd.md F11 "품목 상세 모달") — 버튼 · 목표가 입력칸은 제외
  const open = () => openMarketModal({ watch, data: quotes?.data || {}, demo: store.demo, id: item.id, actions: modalActions });
  return el('li', {
    class: `mk-row opens${reached ? ' reached' : ''}`, dataset: { id: String(item.id) },
    tabindex: '0', title: '눌러서 시세 자세히 보기', 'aria-label': `${item.name} 시세 자세히 보기`,
    onclick: (e) => { if (!e.target.closest('button, input, select, form, a')) open(); },
    onkeydown: (e) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      open();
    },
  },
    el('div', { class: 'mk-main' },
      el('strong', { class: 'mk-name', title: item.name }, item.name),
      sub && el('span', { class: 'mk-sub' }, sub)),
    sparkline(chartStats(quote)),
    el('div', { class: 'mk-price' },
      el('strong', { class: 'mk-now', title: '현재 최저가' }, formatGold(price)),
      el('span', { class: `mk-rate ${rate.cls}`, title: '전날 평균가 대비' }, rate.text)),
    el('div', { class: 'mk-actions' },
      el('button', {
        class: `mk-icon mk-target-btn${item.target ? ' on' : ''}`, type: 'button',
        // 종 그림 · "알림 설정" 문구 (사용자 결정, 2026-12-07 — 예전엔 과녁 · "목표가 정하기")
        title: '알림 설정', 'aria-label': `${item.name} 알림 설정`,
        onclick: () => { editingId = editingId === item.id ? null : item.id; draw(); },
      }, bellIcon(Boolean(item.target))),
      el('button', {
        class: 'mk-icon mk-del', type: 'button', title: '관심 품목에서 빼기', 'aria-label': `${item.name} 삭제`,
        onclick: () => removeItem(item.id),
      }, '×')),
    item.target && editingId !== item.id && el('div', { class: 'mk-target' },
      reached ? '목표 도달 · ' : '목표 · ',
      `${formatGold(item.target.price)} ${item.target.dir === 'above' ? '이상' : '이하'}`),
    editingId === item.id && targetEditor(item),
  );
}

/** 종 아이콘 (알림 설정 버튼) — 알림을 정해 두면 채워진다.
 * 종 그림은 위 5 ~ 아래 22.1이라 아래로 치우침 → viewBox를 1.5 내려 버튼 정가운데에 */
function bellIcon(filled) {
  return svgEl('svg', { viewBox: '0 1.5 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.9H4.4z', fill: filled ? 'currentColor' : 'none' }),
    svgEl('path', { d: 'M10 20.6a2.1 2.1 0 0 0 4 0' }));
}

/** 목표가 입력 줄: 가격 · 방향(이하/이상) · 저장 · 삭제 */
function targetEditor(item) {
  const input = el('input', {
    class: 'mk-input', type: 'number', min: '0', step: 'any', inputmode: 'decimal',
    placeholder: '골드', 'aria-label': '목표가', value: item.target ? String(item.target.price) : '',
  });
  const dir = el('select', { class: 'mk-select', 'aria-label': '방향' },
    el('option', { value: 'below' }, '이하로 내려가면'),
    el('option', { value: 'above' }, '이상으로 오르면'));
  dir.value = item.target?.dir || 'below';

  const form = el('form', { class: 'mk-target-edit' },
    input, dir,
    el('button', { class: 'mk-btn primary', type: 'submit' }, '저장'),
    item.target && el('button', {
      // 삭제도 저장과 같은 색 · 글자색 (사용자 결정, 2026-12-07 — 예전엔 흐린 '지우기')
      class: 'mk-btn primary', type: 'button', 'aria-label': `${item.name} 알림 삭제`,
      onclick: async () => { await store.setTarget(item.id, null); editingId = null; await reload(); },
    }, '삭제'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const price = Number(input.value);
    if (!Number.isFinite(price) || price <= 0) {
      input.focus();
      return;
    }
    await store.setTarget(item.id, { price, dir: dir.value });
    editingId = null;
    await reload();
    // 저장하자마자 이미 닿아 있으면 서비스 워커가 바로 알림을 보내게 한다 (체험 모드는 알림 없음)
    if (!store.demo) chrome.runtime.sendMessage({ type: 'loa-market-targets' }).catch(() => {});
  });
  requestAnimationFrame(() => input.focus());
  return form;
}

/** 상세 모달의 별(등록 · 취소) · 종(금액 알림) 버튼이 쓰는 동작 — 저장은 패널과 같은 store를 거치고, 끝나면 패널 · 모달을 함께 다시 그린다 */
const modalActions = {
  async register(item, quote) {
    // 검색 결과와 같은 모양으로 넘겨 바로 시세를 채우게 한다
    await store.add({
      ...item,
      currentMinPrice: quote?.currentMinPrice ?? null,
      yDayAvgPrice: quote?.yDayAvgPrice ?? null,
      recentPrice: quote?.recentPrice ?? null,
    });
    if (item.target) await store.setTarget(item.id, item.target); // 빼기 전에 정해 둔 금액 알림을 되살림
    await reload();
  },
  async unregister(id) {
    await removeItem(id);
  },
  // 모달 오른쪽 위 검색창 — "+ 품목"과 같은 검색, 고른 품목은 저장하지 않고 미리 본다
  search: (query) => store.search(query),
  categories: () => store.categories(),
  preview: (found) => store.preview(found),
  // 상세 모달의 새로고침: 그 품목만 다시 받는다. 등록한 품목은 저장하고 패널 · 모달을 다시 그린다
  async refreshItem(item, { registered, prev }) {
    const quote = await store.refreshItem(item, { save: registered, prev });
    if (registered) {
      await reload();
      if (!store.demo) chrome.runtime.sendMessage({ type: 'loa-market-targets' }).catch(() => {}); // 새 값으로 목표가 확인
    }
    return quote;
  },
  async setTarget(id, target) {
    await store.setTarget(id, target);
    await reload();
    // 저장하자마자 이미 닿아 있으면 서비스 워커가 바로 알림을 보내게 한다 (체험 모드는 알림 없음)
    if (!store.demo && target) chrome.runtime.sendMessage({ type: 'loa-market-targets' }).catch(() => {});
  },
};

async function removeItem(id) {
  if (editingId === id) editingId = null;
  await store.remove(id);
  await reload();
}

/* ───────── "+ 품목" 검색 ───────── */
async function fillCategories() {
  if (categoriesLoaded) return;
  const select = $('market-category');
  try {
    const cats = await store.categories();
    select.replaceChildren(
      el('option', { value: '' }, '전체 분류'),
      ...cats.map((c) => el('option', { value: String(c.code) }, c.name)));
    categoriesLoaded = true;
  } catch {
    // 분류를 못 받아도 이름 검색은 해 본다
    select.replaceChildren(el('option', { value: '' }, '전체 분류'));
  }
}

function toggleSearch(open = $('market-search').hidden) {
  const form = $('market-search');
  form.hidden = !open;
  $('market-add').setAttribute('aria-expanded', String(open));
  $('market-add').textContent = open ? '닫기' : '+ 품목';
  if (open) {
    fillCategories();
    $('market-query').focus();
  } else {
    replaceChildren($('market-results'));
  }
}

async function runSearch() {
  const name = $('market-query').value.trim();
  const categoryCode = $('market-category').value;
  const results = $('market-results');
  if (!name.replace(/\s+/g, '')) {
    replaceChildren(results, el('li', { class: 'mk-result-note' }, '품목 이름을 입력해 주세요.'));
    return;
  }
  replaceChildren(results, el('li', { class: 'mk-result-note' }, categoryCode ? '찾는 중…' : '모든 분류에서 찾는 중…'));
  let found;
  try {
    found = await store.search({ name, categoryCode });
  } catch (err) {
    // 분류 없이 찾다가 거절되면 분류를 고르라고 안내한다
    const msg = err.code === 'HTTP' && !categoryCode ? '분류를 고른 뒤 다시 찾아 주세요.' : (err.message || errorMessage(err));
    replaceChildren(results, el('li', { class: 'mk-result-note error' }, msg));
    return;
  }
  if (!found.length) {
    replaceChildren(results, el('li', { class: 'mk-result-note' }, '찾는 품목이 없어요.'));
    return;
  }
  const have = new Set(watch.map((w) => w.id));
  replaceChildren(results, found.slice(0, 10).map((f) => {
    const added = have.has(f.id);
    return el('li', {},
      el('button', {
        class: 'mk-result', type: 'button', disabled: added || watch.length >= MAX_WATCH,
        onclick: () => addItem(f),
      },
        el('span', { class: 'mk-result-name' }, f.name),
        el('span', { class: 'mk-result-sub' }, [f.categoryName, f.grade, f.bundleCount > 1 && `${f.bundleCount}개 단위`].filter(Boolean).join(' · ')),
        el('span', { class: 'mk-result-price' }, added ? '추가됨' : formatGold(f.currentMinPrice))));
  }));
}

async function addItem(found) {
  try {
    await store.add(found);
  } catch (err) {
    replaceChildren($('market-results'), el('li', { class: 'mk-result-note error' }, err.message || errorMessage(err)));
    return;
  }
  toggleSearch(false);
  await reload();
}

/* ───────── 불러오기 ───────── */
/** 저장된 목록 · 시세로 다시 그린다 (API는 부르지 않음) */
async function reload() {
  [watch, quotes] = await Promise.all([store.list(), store.cached()]);
  draw();
}

/** 체험 ↔ 실제 저장소를 고르고, 저장된 값으로 먼저 그린 뒤 30분이 지났으면 뒤에서 새로 받는다 (skills.md S3) */
export async function renderMarket({ force = false } = {}) {
  const demo = !(await getApiKey());
  const next = demo ? (demoStore ??= createDemoMarketStore()) : MARKET_STORE;
  if (next !== store) {
    store = next;
    categoriesLoaded = false;
    editingId = null;
  }
  lastError = null;
  await reload();

  if (!watch.length) return;
  const btn = $('market-refresh');
  btn.classList.add('spinning');
  try {
    quotes = await store.refresh({ force });
    lastError = null;
    if (!store.demo) chrome.runtime.sendMessage({ type: 'loa-market-targets' }).catch(() => {});
  } catch (err) {
    lastError = err; // 저장된 시세가 있으면 그대로 두고 위에 안내만
  } finally {
    btn.classList.remove('spinning');
  }
  watch = await store.list();
  draw();
}

export function setupMarket() {
  setupMarketModal();
  $('market-refresh').addEventListener('click', () => renderMarket({ force: true }));
  $('market-add').addEventListener('click', () => toggleSearch());
  $('market-search').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch();
  });

  renderMarket();
  // 갱신 시각 글자("n분 전")를 맞추려고 1분마다 다시 그린다
  setInterval(() => { if (watch.length && !editingId) draw(); }, 60 * 1000);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[KEYS.API_KEY]) renderMarket();
    // 서비스 워커가 30분마다 받은 시세 · 다른 새 탭에서 바꾼 목록을 반영 (체험 모드는 영향 없음)
    else if (!store.demo && (changes[KEYS.CACHE_MARKET] || changes[KEYS.MARKET_WATCH]) && !editingId) reload();
  });
}
