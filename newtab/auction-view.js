// 경매장 검색 패널 (prd.md F17): 관심 조건 목록 · 가장 싼 즉시 구매가 · 매물 수 · 목표가 · "+ 검색"
//
// 거래소 시세 패널(market-view.js)과 같은 틀. 데이터는 store를 거쳐서만 — API 키가 있으면 lib/auction.js(AUCTION_STORE),
// 없으면 lib/demo.js의 저장하지 않는 체험 저장소. 목표가 알림은 서비스 워커만 보낸다.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { KEYS, getApiKey } from '../lib/storage.js';
import { AUCTION_STORE, MAX_AUCTION_WATCH, isAuctionReached } from '../lib/auction.js';
import { formatGold } from '../lib/market.js';
import { createDemoAuctionStore } from '../lib/demo.js';
import { errorMessage } from '../lib/loa-api.js';
import { formatAgo } from '../lib/time.js';
import { openAuctionModal, updateAuctionModal, setupAuctionModal } from './auction-modal.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_ERRORS = new Set(['NO_KEY', 'UNAUTHORIZED']);

let store = AUCTION_STORE;
let demoStore = null;
let watch = [];
let cache = null;          // { savedAt, data: { 조건 id: { lowest, total } } }
let editingId = null;      // 목표가를 고치고 있는 조건
let lastError = null;

const notifyWorker = () => { if (!store.demo) chrome.runtime.sendMessage({ type: 'loa-auction-targets' }).catch(() => {}); };

/* ───────── 그리기 ───────── */
function notice(message, { error = false, withSettings = false } = {}) {
  return el('p', { class: error ? 'notice error' : 'notice' },
    message,
    withSettings && el('button', { class: 'link-btn', type: 'button', onclick: () => chrome.runtime.openOptionsPage() }, '설정 열기'));
}

function demoBand() {
  return el('div', { class: 'demo-notice' },
    el('span', { class: 'demo-tag' }, '체험 모드'),
    el('span', { class: 'demo-text' }, '샘플 매물이에요. 바꾼 내용은 저장되지 않고 알림도 보내지 않아요.'),
    el('button', { class: 'link-btn', type: 'button', onclick: () => chrome.runtime.openOptionsPage() }, 'API 키 넣기'));
}

function draw() {
  const data = cache?.data || {};
  updateAuctionModal({ watch, data, demo: store.demo });
  $('auction-meta').textContent = store.demo ? '체험' : cache?.savedAt && watch.length ? `${formatAgo(cache.savedAt)} 갱신` : `${watch.length} / ${MAX_AUCTION_WATCH}`;
  const errorBox = lastError && notice(lastError.message || errorMessage(lastError),
    { error: true, withSettings: SETTINGS_ERRORS.has(lastError.code) });
  if (!watch.length) {
    replaceChildren($('auction-body'), store.demo && demoBand(), errorBox,
      el('p', { class: 'notice mk-empty' }, '검색 조건을 저장해 보세요. 아래 "+ 검색"에서 찾고 별을 누르면 여기서 가장 싼 즉시 구매가를 지켜봐요.'));
    return;
  }
  replaceChildren($('auction-body'), store.demo && demoBand(), errorBox,
    el('ul', { class: 'mk-list ac-list' }, watch.map((w) => row(w, data[w.id]))));
}

function row(w, quote) {
  const lowest = quote?.lowest ?? null;
  const reached = isAuctionReached(w.target, lowest);
  const open = () => openModal(w.query);
  return el('li', {
    class: `mk-row opens ac-row${reached ? ' reached' : ''}`, tabindex: '0',
    title: '눌러서 매물 보기', 'aria-label': `${w.label} 매물 보기`,
    onclick: (e) => { if (!e.target.closest('button, input, select, form, a')) open(); },
    onkeydown: (e) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      open();
    },
  },
    el('div', { class: 'mk-main' },
      el('strong', { class: 'mk-name ac-name', title: w.label }, w.label),
      el('span', { class: 'mk-sub' }, quote ? `매물 ${quote.total.toLocaleString('ko-KR')}개` : '아직 못 받았어요')),
    el('div', { class: 'mk-price' },
      el('strong', { class: 'mk-now', title: '가장 싼 즉시 구매가' }, formatGold(lowest)),
      el('span', { class: 'mk-rate flat' }, '즉시 구매가')),
    el('div', { class: 'mk-actions' },
      el('button', {
        class: `mk-icon mk-target-btn${w.target ? ' on' : ''}`, type: 'button', title: '알림 설정', 'aria-label': `${w.label} 알림 설정`,
        onclick: () => { editingId = editingId === w.id ? null : w.id; draw(); },
      }, bellIcon(Boolean(w.target))),
      el('button', {
        class: 'mk-icon mk-del', type: 'button', title: '관심 조건에서 빼기', 'aria-label': `${w.label} 삭제`,
        onclick: () => removeWatch(w.id),
      }, '×')),
    w.target && editingId !== w.id && el('div', { class: 'mk-target' },
      reached ? '목표 도달 · ' : '목표 · ', `즉시 구매가 ${formatGold(w.target.price)} 이하`),
    editingId === w.id && targetEditor(w));
}

function bellIcon(filled) {
  return svgEl('svg', { viewBox: '0 1.5 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.9H4.4z', fill: filled ? 'currentColor' : 'none' }),
    svgEl('path', { d: 'M10 20.6a2.1 2.1 0 0 0 4 0' }));
}

/** 목표가 입력 줄: 금액 · "이하" · 저장 · 삭제 */
function targetEditor(w) {
  const input = el('input', {
    class: 'mk-input', type: 'number', min: '0', step: '1', inputmode: 'numeric',
    placeholder: '골드', 'aria-label': '알림 받을 즉시 구매가', value: w.target ? String(w.target.price) : '',
  });
  const form = el('form', { class: 'mk-target-edit' },
    input, el('span', { class: 'ac-dir' }, '이하'),
    el('button', { class: 'mk-btn primary', type: 'submit' }, '저장'),
    w.target && el('button', {
      class: 'mk-btn primary', type: 'button', 'aria-label': `${w.label} 알림 삭제`,
      onclick: async () => { await store.setTarget(w.id, null); editingId = null; await reload(); },
    }, '삭제'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const price = Number(input.value);
    if (!Number.isFinite(price) || price <= 0) {
      input.focus();
      return;
    }
    await store.setTarget(w.id, { price });
    editingId = null;
    await reload();
    notifyWorker();
  });
  requestAnimationFrame(() => input.focus());
  return form;
}

/** 모달이 쓰는 동작 — 저장은 패널과 같은 store를 거치고, 끝나면 패널 · 모달을 함께 다시 그린다 */
const modalActions = {
  options: () => store.options(),
  search: (query, page) => store.search(query, page),
  async save({ query, label }) {
    await store.add({ query, label });
    await reload();
  },
  async remove(id) { await removeWatch(id); },
  async setTarget(id, target) {
    await store.setTarget(id, target);
    await reload();
    if (target) notifyWorker();
  },
};

function openModal(query = {}) {
  openAuctionModal({ watch, data: cache?.data || {}, demo: store.demo, query, actions: modalActions });
}

async function removeWatch(id) {
  if (editingId === id) editingId = null;
  await store.remove(id);
  await reload();
}

/* ───────── 불러오기 ───────── */
async function reload() {
  [watch, cache] = await Promise.all([store.list(), store.cached()]);
  draw();
}

/** 저장된 값으로 먼저 그리고 30분이 지났으면 뒤에서 새로 받는다 (skills.md S3) */
export async function renderAuction({ force = false } = {}) {
  const demo = !(await getApiKey());
  const next = demo ? (demoStore ??= createDemoAuctionStore()) : AUCTION_STORE;
  if (next !== store) {
    store = next;
    editingId = null;
  }
  lastError = null;
  await reload();
  if (!watch.length) return;
  const btn = $('auction-refresh');
  btn.classList.add('spinning');
  try {
    cache = await store.refresh({ force });
    notifyWorker();
  } catch (err) {
    lastError = err;
  } finally {
    btn.classList.remove('spinning');
  }
  watch = await store.list();
  draw();
}

export function setupAuction() {
  setupAuctionModal();
  $('auction-refresh').addEventListener('click', () => renderAuction({ force: true }));
  $('auction-add').addEventListener('click', () => openModal({}));
  renderAuction();
  setInterval(() => { if (watch.length && !editingId) draw(); }, 60 * 1000);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[KEYS.API_KEY]) renderAuction();
    else if (!store.demo && (changes[KEYS.CACHE_AUCTION] || changes[KEYS.AUCTION_WATCH]) && !editingId) reload();
  });
}
