// 메모 카드 여러 장 (prd.md F12, 사용자 결정 2026-12-07)
//
// - 검색창 밑 "메모" 버튼 = 모든 메모 열기/닫기, 마우스를 올리면 나오는 + = 한 장 더 (제한 없음)
// - 제목 · 내용은 저장 버튼 없이 쓰는 대로 chrome.storage.local에 저장 (KEYS.MEMOS 하나에 모두)
// - 메모마다 제목 줄로 끌어 옮기고, 압핀으로 고정하고, 오른쪽 아래 모서리로 크기를 바꾼다 (최소 250×250)
// - "메모 삭제" → 확인 창 → 확인이면 지우고(복구 불가) "메모가 삭제 되었습니다." 알림
// - 바깥 클릭 · Esc로는 닫지 않는다 (쓰는 중에 사라지지 않게)
// - 최소화 왼쪽 "가" = 글자 서식 창, "메모 삭제" 왼쪽 웃는 얼굴 = 이모지 창 (newtab/memo-tools.js, 사용자 결정 2026-12-11)

import { KEYS, getValue, setValue } from '../lib/storage.js';
import { el, svgEl } from '../lib/dom.js';
import { makeDraggable, clampPosition } from './drag.js';
import { applyMemoFormat, toggleFormat, toggleEmoji, trackCaret, closeMemoTools } from './memo-tools.js';

/** 이만큼(ms) 쓰기를 멈추면 저장 — 한 글자마다 저장하지 않게 */
const SAVE_DELAY = 400;
/** 크기를 바꾸는 동안 계속 저장하지 않게 */
const SIZE_SAVE_DELAY = 300;
/** 고정 안 한 메모의 처음 자리 · 여러 장이면 한 장마다 이만큼 비껴 놓는다 */
const HOME = { left: 24, top: 170 };
const CASCADE = 28;
/** 메모 카드는 늘 패널(19~) 위. 메모끼리는 누른 것이 앞 */
const Z_BASE = 40;
/** "메모가 삭제 되었습니다." 알림이 저절로 사라지기까지 */
const TOAST_MS = 2000;

const $ = (id) => document.getElementById(id);

let memos = []; // [{ id, title, body, pin, size }] — 저장하는 모양 그대로
const cards = new Map(); // id → { card, title, body }
let order = []; // 앞뒤 순서 (뒤일수록 앞에 보임)
let saveTimer = 0;
let resizeObserver = null;

export async function setupMemo() {
  memos = await loadMemos();
  resizeObserver = new ResizeObserver(onResize);
  for (const memo of memos) makeCard(memo);

  $('memo-open').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleAll();
  });
  $('memo-add').addEventListener('click', (e) => {
    e.stopPropagation();
    addMemo();
  });
  setupToast();

  window.addEventListener('pagehide', flush); // 새 탭을 닫기 직전에 쓴 글자까지
  window.addEventListener('resize', () => {
    for (const memo of memos) {
      const c = cards.get(memo.id);
      if (memo.pin && isOpen(c.card)) clampPosition(c.card, memo.pin.left, memo.pin.top);
    }
  });
  chrome.storage.onChanged.addListener(onStorageChange);
  document.addEventListener('loa-close-all', closeAll);
  document.addEventListener('loa-reopen-all', (e) => reopen(e.detail?.memos || []));

  // 새 탭을 열면 고정한 메모는 그 자리에 열어 둔다 (끌어서 끈 것은 닫힌 채로)
  for (const memo of memos) if (memo.pin && !memo.pin.closed) show(memo, { focus: false });
  syncButton();
}

/* ───────── 저장 ───────── */

/** 저장된 메모 목록 — 예전 한 장짜리 메모(KEYS.MEMO …)가 있으면 첫 메모로 옮긴다 */
async function loadMemos() {
  const list = await getValue(KEYS.MEMOS, null);
  if (Array.isArray(list)) return list;
  const [old, pin, size] = await Promise.all([getValue(KEYS.MEMO, null), getValue(KEYS.MEMO_PIN, null), getValue(KEYS.MEMO_SIZE, null)]);
  const migrated = old || pin || size ? [{ id: newId(), title: old?.title || '', body: old?.body || '', pin, size }] : [];
  await setValue(KEYS.MEMOS, migrated);
  await chrome.storage.local.remove([KEYS.MEMO, KEYS.MEMO_PIN, KEYS.MEMO_SIZE]);
  return migrated;
}

const newId = () => crypto.randomUUID();

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  return setValue(KEYS.MEMOS, memos);
}
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY);
}
function flush() {
  if (saveTimer) saveNow();
}

/** 다른 새 탭에서 바뀐 메모 — 카드를 더하고 빼고, 지금 쓰고 있는 칸은 덮지 않는다 */
function onStorageChange(changes, area) {
  if (area !== 'local' || !changes[KEYS.MEMOS]) return;
  const next = changes[KEYS.MEMOS].newValue || [];
  if (next === memos) return;
  const ids = new Set(next.map((m) => m.id));
  for (const memo of [...memos]) if (!ids.has(memo.id)) removeCard(memo.id);
  for (const fresh of next) {
    const mine = memos.find((m) => m.id === fresh.id);
    if (!mine) {
      memos.push({ ...fresh });
      makeCard(memos[memos.length - 1]);
      continue;
    }
    const c = cards.get(fresh.id);
    if (document.activeElement !== c.title) mine.title = c.title.value = fresh.title || '';
    if (document.activeElement !== c.body) mine.body = c.body.value = fresh.body || '';
    if (JSON.stringify(mine.format || null) !== JSON.stringify(fresh.format || null)) {
      mine.format = fresh.format;
      applyMemoFormat(c.body, mine.format);
    }
  }
  syncButton();
}

/* ───────── 카드 ───────── */

function pinIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { class: 'pin-head', d: 'M8.5 3.5h7M10 3.5v5.2L7 12.5h10l-3-3.8V3.5' }),
    svgEl('path', { d: 'M12 12.5v8' }));
}

/** 글자 서식 버튼 — "가" 글자 밑에 밑줄 */
function fmtIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M5 17L10 5l5 12M6.8 13h6.4' }),
    svgEl('path', { d: 'M17 9v8M17 13h2.5' }),
    svgEl('path', { d: 'M4 20.5h16', 'stroke-width': 2.2 }));
}
/** 이모지 버튼 — 웃는 얼굴 */
function emojiIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('circle', { cx: 12, cy: 12, r: 8.5 }),
    svgEl('path', { d: 'M8.5 14.2c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2' }),
    svgEl('path', { d: 'M9.3 9.6h.01M14.7 9.6h.01', 'stroke-width': 2.6 }));
}

/** 메모 한 장의 카드를 만들어 붙인다 (처음엔 닫힌 채) */
function makeCard(memo) {
  const title = el('input', { class: 'memo-title', type: 'text', placeholder: '제목', maxlength: 40, 'aria-label': '메모 제목', spellcheck: 'false' });
  const body = el('textarea', { class: 'memo-body', placeholder: '내용을 입력해주세요.', maxlength: 5000, 'aria-label': '메모 내용' });
  const pinBtn = el('button', { class: 'pin-btn', type: 'button', 'aria-pressed': 'false', 'aria-label': '메모 위치 고정' }, pinIcon());
  const minBtn = el('button', { class: 'memo-min', type: 'button' });
  // 최소화했을 때만 보이는 X — "메모 삭제"와 같은 확인 창을 거친다 (사용자 결정, 2026-12-08)
  const closeBtn = el('button', { class: 'memo-close', type: 'button', 'aria-label': '메모 삭제', title: '메모 삭제' },
    svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true' },
      svgEl('path', { d: 'M7 7l10 10M17 7L7 17' })));
  const del = el('button', { class: 'memo-delete', type: 'button' }, '메모 삭제');
  // 글자 서식(최소화 왼쪽) · 이모지(메모 삭제 왼쪽) — 사용자 결정, 2026-12-11
  const fmtBtn = el('button', { class: 'memo-fmt', type: 'button', 'aria-label': '글자 서식', title: '글자 서식 (글꼴 · 크기 · 색 · 스타일)', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, fmtIcon());
  const emojiBtn = el('button', { class: 'memo-emoji', type: 'button', 'aria-label': '이모지', title: '이모지', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, emojiIcon());
  const card = el('article', { class: 'panel widget memo', 'aria-label': '메모', dataset: { memoId: memo.id } },
    el('header', { class: 'widget-head' }, title, closeBtn, fmtBtn, minBtn, pinBtn),
    // 내용 칸 위에 스티커 자리를 겹쳐 둔다 — 글자와 상관없이 놓이고 스크롤해도 제자리 (prd.md F15 "메모 안에 넣기", newtab/sticker-view.js)
    el('div', { class: 'memo-body-wrap' }, body, el('div', { class: 'memo-sticker-box', dataset: { memoId: memo.id } })),
    el('footer', { class: 'memo-foot' }, emojiBtn, del),
    // 네 모서리 크기 조절 손잡이 (사용자 결정, 2026-12-11 — 예전엔 CSS resize로 오른쪽 아래만)
    ...RESIZE_CORNERS.map((c) => el('span', { class: `card-resize card-resize-${c}`, dataset: { corner: c }, 'aria-hidden': 'true' })));
  card.inert = true;
  title.value = memo.title || '';
  body.value = memo.body || '';
  applyMemoFormat(body, memo.format);
  if (memo.size) {
    card.style.width = `${memo.size.width}px`;
    card.style.height = `${memo.size.height}px`;
  }
  document.body.append(card);
  cards.set(memo.id, { card, title, body, pinBtn, minBtn, closeBtn, lastSize: memo.size ? `${memo.size.width}x${memo.size.height}` : '' });
  order.push(memo.id);

  // 쓰는 대로 저장
  title.addEventListener('input', () => { memo.title = title.value; saveSoon(); });
  body.addEventListener('input', () => { memo.body = body.value; saveSoon(); });
  title.addEventListener('blur', flush);
  body.addEventListener('blur', flush);
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { // 제목에서 Enter = 내용으로
      e.preventDefault();
      body.focus();
    }
  });
  card.addEventListener('pointerdown', () => bringToFront(memo.id));
  const parts = { card, title, body };
  trackCaret(memo, parts);
  fmtBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFormat(memo, parts, fmtBtn, saveNow); });
  emojiBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleEmoji(memo, parts, emojiBtn); });
  del.addEventListener('click', () => askDelete(memo));
  cards.get(memo.id).closeBtn.addEventListener('click', (e) => { e.stopPropagation(); askDelete(memo); });
  setupPin(memo);
  setupMinimize(memo);
  setupDrag(memo);
  setupResize(memo);
  resizeObserver.observe(card);
  bringToFront(memo.id);
  // 스티커가 이 메모의 자리를 찾아 들어오게 (sticker-view.js)
  document.dispatchEvent(new CustomEvent('loa-memo-card', { detail: { id: memo.id } }));
}

function removeCard(id) {
  const c = cards.get(id);
  if (!c) return;
  closeMemoTools(id);
  resizeObserver.unobserve(c.card);
  c.card.remove();
  cards.delete(id);
  document.dispatchEvent(new CustomEvent('loa-memo-removed', { detail: { id } })); // 메모 안 스티커도 함께 지운다
  order = order.filter((x) => x !== id);
  memos = memos.filter((m) => m.id !== id);
}

const isOpen = (card) => card.classList.contains('open');

function bringToFront(id) {
  order = [...order.filter((x) => x !== id), id];
  order.forEach((x, i) => { cards.get(x).card.style.zIndex = String(Z_BASE + i); });
}

/** 고정 안 한 메모가 놓일 자리 — 이미 열려 있는 고정 안 한 메모 수만큼 비껴서 */
function homeFor(memo) {
  const others = memos.filter((m) => m !== memo && !m.pin && isOpen(cards.get(m.id).card)).length;
  const step = (others * CASCADE) % Math.max(CASCADE, window.innerHeight / 2);
  return { left: HOME.left + step, top: HOME.top + step };
}

function show(memo, { focus = true } = {}) {
  const { card, title, body } = cards.get(memo.id);
  if (memo.pin?.closed) {
    delete memo.pin.closed; // 끌어서 껐던 고정 메모를 다시 켰다 → 다음 새 탭부터 다시 열려 있게
    saveNow();
  }
  const at = memo.pin || homeFor(memo); // 고정 안 한 메모는 늘 처음 자리에서
  clampPosition(card, at.left, at.top);
  card.classList.add('open');
  card.inert = false;
  bringToFront(memo.id);
  if (focus) (title.value ? body : title).focus({ preventScroll: true });
  syncButton();
}

function hide(memo) {
  const { card } = cards.get(memo.id);
  flush();
  closeMemoTools(memo.id);
  card.classList.remove('open');
  card.inert = true;
  syncButton();
}

/** 메모 버튼: 하나라도 열려 있으면 모두 닫고, 아니면 모두 연다 (하나도 없으면 한 장 새로) */
function toggleAll() {
  if (!memos.length) {
    addMemo();
    return;
  }
  const anyOpen = memos.some((m) => isOpen(cards.get(m.id).card));
  for (const memo of memos) {
    if (anyOpen) hide(memo);
    else show(memo, { focus: false });
  }
  if (!anyOpen) {
    const last = memos[memos.length - 1];
    show(last); // 마지막 메모를 맨 앞에, 커서도 거기에
  }
}

/** 모두 닫기 (close-all.js): 열린 메모를 다 닫는다 — 고정 메모는 끌어서 끈 것처럼 자리를 기억한 채 닫힌 상태로 */
function closeAll() {
  let changed = false;
  for (const memo of memos) {
    if (!isOpen(cards.get(memo.id).card)) continue;
    if (memo.pin) { memo.pin = { ...memo.pin, closed: true }; changed = true; }
    hide(memo);
  }
  if (changed) saveNow();
}

/** 다시 열기 (close-all.js): 닫기 전 열려 있던 메모를 같은 자리에 (앞뒤 순서도 그대로) */
function reopen(list) {
  for (const { id, left, top } of list) {
    const memo = memos.find((m) => m.id === id);
    if (!memo) continue; // 그사이 다른 탭에서 지운 메모
    show(memo, { focus: false });
    if (!memo.pin) clampPosition(cards.get(id).card, left, top);
  }
}

/** + 버튼: 메모 한 장 더 (제한 없음) */
function addMemo() {
  const memo = { id: newId(), title: '', body: '', pin: null, size: null };
  memos.push(memo);
  makeCard(memo);
  saveNow();
  show(memo);
}

/** 메모 버튼은 메모가 하나라도 열려 있으면 켜진 모양 */
function syncButton() {
  const anyOpen = memos.some((m) => isOpen(cards.get(m.id).card));
  $('memo-open').setAttribute('aria-expanded', String(anyOpen));
}

/* ───────── 끌기 · 압핀 · 크기 ───────── */

function setupPin(memo) {
  const { card, pinBtn } = cards.get(memo.id);
  const sync = () => {
    pinBtn.setAttribute('aria-pressed', String(Boolean(memo.pin)));
    pinBtn.title = memo.pin ? '위치 고정 해제' : '이 위치에 고정 (새 탭에서도 여기에 열림)';
    card.classList.toggle('pinned', Boolean(memo.pin));
  };
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (memo.pin) {
      memo.pin = null;
    } else {
      const rect = card.getBoundingClientRect();
      memo.pin = clampPosition(card, rect.left, rect.top);
    }
    saveNow();
    sync();
  });
  sync();
}

/** 압핀 왼쪽 최소화(─) ↔ 최대화(□): 최소화하면 제목 4글자 폭의 제목 줄만 남는다 (사용자 결정, 2026-12-07) */
function setupMinimize(memo) {
  const { card, minBtn, body } = cards.get(memo.id);
  const sync = () => {
    const min = Boolean(memo.min);
    card.classList.toggle('minimized', min);
    minBtn.replaceChildren(svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      min ? svgEl('rect', { x: 5.5, y: 5.5, width: 13, height: 13, rx: 2 }) : svgEl('path', { d: 'M6 12h12' })));
    const label = min ? '메모 최대화' : '메모 최소화';
    minBtn.setAttribute('aria-label', label);
    minBtn.title = min ? '최대화' : '최소화';
    minBtn.setAttribute('aria-expanded', String(!min));
  };
  minBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    memo.min = !memo.min || undefined; // 펼친 메모는 저장값에서 빼 둔다
    if (memo.min) closeMemoTools(memo.id);
    sync();
    saveNow();
    if (!memo.min && isOpen(card)) body.focus({ preventScroll: true });
  });
  sync();
}

function setupDrag(memo) {
  const { card } = cards.get(memo.id);
  makeDraggable(card, {
    // 제목 줄만 잡고 끈다 — 제목 글자(input)는 drag.js가 눌러서 고치는 칸으로 둔다
    canStart: (e) => Boolean(e.target.closest('.widget-head')),
    onMove: (pos) => {
      if (memo.pin) memo.pin = { ...pos };
    },
    onEnd: (moved) => {
      if (moved && memo.pin) saveNow(); // 고정된 채로 옮기면 새 고정 위치
    },
    // 6시 방향 X 버튼에 놓으면 닫는다 — 압핀 고정은 그대로, 위치는 끌기 전 자리 (패널과 같음)
    onDrop: (from) => {
      if (memo.pin) {
        memo.pin = { ...from, closed: true };
        saveNow();
      }
      hide(memo);
    },
  });
}

/**
 * 네 모서리 손잡이로 크기 조절 — 잡은 모서리만 움직이고 맞은편 모서리는 제자리 (사용자 결정, 2026-12-11).
 * 최소 크기는 CSS의 min-width · min-height(250), 화면 밖으로는 커지지 않는다. 크기 저장은 ResizeObserver(onResize)가.
 */
const RESIZE_CORNERS = ['tl', 'tr', 'bl', 'br'];
function setupResize(memo) {
  const { card } = cards.get(memo.id);
  card.querySelectorAll('.card-resize').forEach((handle) => {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || memo.min) return;
      e.preventDefault();
      e.stopPropagation();
      bringToFront(memo.id);
      const corner = handle.dataset.corner;
      const cs = getComputedStyle(card);
      const minW = parseFloat(cs.minWidth) || 0;
      const minH = parseFloat(cs.minHeight) || 0;
      const start = { x: e.clientX, y: e.clientY, left: card.offsetLeft, top: card.offsetTop, w: card.offsetWidth, h: card.offsetHeight };
      const right = start.left + start.w;
      const bottom = start.top + start.h;
      handle.setPointerCapture(e.pointerId);
      card.classList.add('resizing');
      const move = (ev) => {
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        let { left, top } = start;
        let w;
        let h;
        if (corner.includes('l')) { w = Math.min(Math.max(minW, start.w - dx), right); left = right - w; }
        else w = Math.min(Math.max(minW, start.w + dx), window.innerWidth - start.left);
        if (corner.includes('t')) { h = Math.min(Math.max(minH, start.h - dy), bottom); top = bottom - h; }
        else h = Math.min(Math.max(minH, start.h + dy), window.innerHeight - start.top);
        card.style.width = `${Math.round(w)}px`;
        card.style.height = `${Math.round(h)}px`;
        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(top)}px`;
        card.style.right = 'auto';
      };
      const end = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
        card.classList.remove('resizing');
        // 왼쪽 · 위 모서리로 바꾸면 자리도 바뀐다 — 고정한 메모면 새 자리를 고정 위치로
        if (memo.pin && (card.offsetLeft !== start.left || card.offsetTop !== start.top)) {
          memo.pin = { left: card.offsetLeft, top: card.offsetTop };
          saveNow();
        }
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
    });
  });
}

/** 모서리 손잡이로 바뀐 크기를 메모마다 저장 */
function onResize(entries) {
  for (const entry of entries) {
    const card = entry.target;
    const memo = memos.find((m) => m.id === card.dataset.memoId);
    const c = memo && cards.get(memo.id);
    if (!c || !isOpen(card)) continue; // 닫혀 있거나 빨려 들어가는 중의 크기는 저장하지 않는다
    // 최소화한 동안은 제목 줄 크기라 저장하지 않는다 — 최대화하면 원래 크기로 돌아가게
    if (memo.min) continue;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const key = `${width}x${height}`;
    if (!width || !height || key === c.lastSize) continue;
    clearTimeout(c.sizeTimer);
    c.sizeTimer = setTimeout(() => {
      c.lastSize = key;
      memo.size = { width, height };
      saveNow();
    }, SIZE_SAVE_DELAY);
  }
}

/* ───────── 삭제 (확인 창 → 알림) ───────── */

/** "삭제시 복구할 수 없습니다. 정말로 삭제하시겠습니까?" — 확인이면 true */
function confirmDelete() {
  const dialog = $('memo-confirm');
  return new Promise((resolve) => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.showModal();
    dialog.querySelector('[value="cancel"]').focus(); // 실수로 Enter를 눌러도 지워지지 않게
  });
}

async function askDelete(memo) {
  if (!(await confirmDelete())) return;
  removeCard(memo.id);
  await saveNow();
  syncButton();
  showToast();
}

let toastTimer = 0;
function setupToast() {
  const toast = $('memo-toast');
  toast.addEventListener('click', hideToast);
  // 확인 창 바깥(어두운 배경)을 누르면 취소
  const dialog = $('memo-confirm');
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close('cancel');
  });
  // 확인 창 안 Esc가 뒤 화면(패널 · 즐겨찾기 화면)까지 닫지 않게
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
}
function showToast() {
  const toast = $('memo-toast');
  clearTimeout(toastTimer);
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('show'));
  toastTimer = setTimeout(hideToast, TOAST_MS);
}
function hideToast() {
  const toast = $('memo-toast');
  clearTimeout(toastTimer);
  toast.classList.remove('show');
  toastTimer = setTimeout(() => { toast.hidden = true; }, 250);
}
