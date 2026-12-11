// 메모 글자 서식 창 · 이모지 창 (prd.md F12, 사용자 결정 2026-12-11)
//
// - 서식: 최소화 버튼 왼쪽 "가" 버튼 → 글꼴 · 크기 · 색 · 스타일. 메모 내용 글자 전체에 적용하고 memo.format에 저장
//   (내용 칸이 일반 textarea라 글자 한 부분만 꾸미지는 않는다)
// - 이모지: "메모 삭제" 왼쪽 웃는 얼굴 버튼 → Win + . 창처럼 분류별 이모지. 맨 위 "넣을 곳: 제목 · 내용"
//   제목 · 내용 칸을 누르면 넣을 곳이 그 칸으로 바뀌고 커서 자리를 기억 → 이모지를 누르면 그 자리에 들어간다
// - 두 창 모두 메모 카드 밖에 하나씩만 만들어 두고 연 버튼 밑에 띄운다 (카드는 overflow: hidden이라)

import { KEYS, getValue, setValue } from '../lib/storage.js';
import { el } from '../lib/dom.js';
import { EMOJI_GROUPS, RECENT_EMOJI_MAX } from '../data/emojis.js';

/** 글꼴 — 인터넷에서 받지 않고 이 PC(Windows)에 있는 글꼴만. 없으면 다음 글꼴로 */
export const MEMO_FONTS = [
  { id: '', name: '기본', css: '' },
  { id: 'malgun', name: '맑은 고딕', css: '"Malgun Gothic", "맑은 고딕", sans-serif' },
  { id: 'gulim', name: '굴림', css: 'Gulim, "굴림", sans-serif' },
  { id: 'dotum', name: '돋움', css: 'Dotum, "돋움", sans-serif' },
  { id: 'batang', name: '바탕', css: 'Batang, "바탕", serif' },
  { id: 'gungsuh', name: '궁서', css: 'Gungsuh, "궁서", serif' },
  { id: 'mono', name: '고정폭', css: '"D2Coding", Consolas, "Courier New", monospace' },
];
const SIZES = [12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36];
const DEFAULT_SIZE = 15; // newtab.css .memo-body와 같게
const COLORS = [
  { value: '#e5484d', name: '빨강' },
  { value: '#f08c2e', name: '주황' },
  { value: '#d9a800', name: '노랑' },
  { value: '#2f9e5a', name: '초록' },
  { value: '#2f6fe0', name: '파랑' },
  { value: '#2a4b7c', name: '남색' },
  { value: '#8a4fd6', name: '보라' },
  { value: '#7a8494', name: '회색' },
];
const STYLES = [
  { key: 'bold', label: 'B', name: '굵게' },
  { key: 'italic', label: 'I', name: '기울임' },
  { key: 'underline', label: 'U', name: '밑줄' },
  { key: 'strike', label: 'S', name: '취소선' },
];

/** 내용 칸에 서식을 입힌다 — 빈 값은 CSS 기본(테마 색 · 기본 글꼴)으로 */
export function applyMemoFormat(body, format = {}) {
  const f = format || {};
  body.style.fontFamily = MEMO_FONTS.find((x) => x.id === f.font)?.css || '';
  body.style.fontSize = f.size ? `${f.size}px` : '';
  body.style.color = f.color || '';
  body.style.fontWeight = f.bold ? '800' : '';
  body.style.fontStyle = f.italic ? 'italic' : '';
  body.style.textDecoration = [f.underline && 'underline', f.strike && 'line-through'].filter(Boolean).join(' ');
}

/* ───────── 공통: 창 하나를 버튼 밑에 띄우고 바깥 클릭 · Esc로 닫기 ───────── */

const open = { fmt: null, emoji: null }; // { pop, anchor, memo, parts }

function place(pop, anchor) {
  pop.hidden = false;
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  let left = a.left + a.width / 2 - w / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  // 밑에 자리가 없으면 버튼 위로
  let top = a.bottom + 8;
  if (top + h > window.innerHeight - 8) top = Math.max(8, a.top - h - 8);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function close(kind, { focus = false } = {}) {
  const cur = open[kind];
  if (!cur) return;
  cur.pop.hidden = true;
  cur.anchor.setAttribute('aria-expanded', 'false');
  open[kind] = null;
  if (focus) cur.anchor.focus({ preventScroll: true });
}

/** 메모가 닫히거나 지워지거나 최소화되면 그 메모의 창도 닫는다 (memo.js가 부름) */
export function closeMemoTools(memoId) {
  for (const kind of ['fmt', 'emoji']) if (open[kind] && (!memoId || open[kind].memo.id === memoId)) close(kind);
}

let globalReady = false;
function setupGlobal() {
  if (globalReady) return;
  globalReady = true;
  // 바깥을 누르면 닫는다 — 같은 메모 카드 안(제목 · 내용 칸)은 바깥이 아니다: 이모지 넣을 자리를 고르는 중일 수 있어서
  document.addEventListener('pointerdown', (e) => {
    for (const kind of ['fmt', 'emoji']) {
      const cur = open[kind];
      if (!cur || cur.pop.contains(e.target) || cur.anchor.contains(e.target)) continue;
      if (kind === 'emoji' && cur.parts.card.contains(e.target)) continue;
      close(kind);
    }
  }, true);
  // Esc = 창만 닫는다 (뒤 패널 · 즐겨찾기 화면까지 닫지 않게)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const kind = open.emoji ? 'emoji' : open.fmt ? 'fmt' : null;
    if (!kind) return;
    e.stopPropagation();
    e.preventDefault();
    close(kind, { focus: true });
  }, true);
  window.addEventListener('resize', () => { closeMemoTools(); });
}

/* ───────── 서식 창 ───────── */

let fmtPop = null;
const fmtRefs = {};

function buildFormatPop() {
  const fontSel = el('select', { class: 'mt-select', 'aria-label': '글꼴' },
    ...MEMO_FONTS.map((f) => el('option', { value: f.id, style: f.css ? `font-family:${f.css}` : '' }, f.name)));
  const sizeSel = el('select', { class: 'mt-select mt-size', 'aria-label': '글자 크기' },
    ...SIZES.map((n) => el('option', { value: String(n) }, `${n}px`)));
  const minus = el('button', { class: 'mt-step', type: 'button', 'aria-label': '글자 작게', title: '작게' }, '−');
  const plus = el('button', { class: 'mt-step', type: 'button', 'aria-label': '글자 크게', title: '크게' }, '+');
  const swatchDefault = el('button', { class: 'mt-swatch mt-swatch-default', type: 'button', 'aria-label': '기본 색', title: '기본 색', dataset: { color: '' } });
  const swatches = COLORS.map((c) => el('button', { class: 'mt-swatch', type: 'button', 'aria-label': c.name, title: c.name, dataset: { color: c.value }, style: `--sw:${c.value}` }));
  const picker = el('input', { class: 'mt-picker', type: 'color', 'aria-label': '색 직접 고르기', title: '직접 고르기' });
  const styleBtns = STYLES.map((s) => el('button', { class: `mt-style mt-style-${s.key}`, type: 'button', 'aria-pressed': 'false', 'aria-label': s.name, title: s.name, dataset: { key: s.key } }, s.label));
  const reset = el('button', { class: 'mt-reset', type: 'button' }, '기본으로');

  fmtPop = el('div', { class: 'memo-tool-pop memo-fmt-pop', id: 'memo-fmt-pop', role: 'dialog', 'aria-label': '글자 서식', hidden: '' },
    el('p', { class: 'mt-title' }, '글자 서식'),
    el('div', { class: 'mt-row' }, el('span', { class: 'mt-label' }, '글꼴'), fontSel),
    el('div', { class: 'mt-row' }, el('span', { class: 'mt-label' }, '크기'), el('div', { class: 'mt-inline' }, minus, sizeSel, plus)),
    el('div', { class: 'mt-row mt-row-top' }, el('span', { class: 'mt-label' }, '색'), el('div', { class: 'mt-swatches' }, swatchDefault, ...swatches, picker)),
    el('div', { class: 'mt-row' }, el('span', { class: 'mt-label' }, '스타일'), el('div', { class: 'mt-inline' }, ...styleBtns)),
    el('div', { class: 'mt-foot' }, reset));
  document.body.append(fmtPop);
  Object.assign(fmtRefs, { fontSel, sizeSel, minus, plus, swatches: [swatchDefault, ...swatches], picker, styleBtns, reset });

  const update = (patch) => {
    const cur = open.fmt;
    if (!cur) return;
    const next = { ...(cur.memo.format || {}), ...patch };
    for (const k of Object.keys(next)) if (next[k] === '' || next[k] === false || next[k] == null) delete next[k];
    cur.memo.format = Object.keys(next).length ? next : undefined;
    applyMemoFormat(cur.parts.body, cur.memo.format);
    cur.onChange();
    syncFormatPop(cur.memo.format);
  };
  fontSel.addEventListener('change', () => update({ font: fontSel.value }));
  sizeSel.addEventListener('change', () => update({ size: Number(sizeSel.value) === DEFAULT_SIZE ? null : Number(sizeSel.value) }));
  const step = (dir) => {
    const now = open.fmt?.memo.format?.size || DEFAULT_SIZE;
    const i = SIZES.indexOf(now);
    const n = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? SIZES.indexOf(DEFAULT_SIZE) : i) + dir))];
    update({ size: n === DEFAULT_SIZE ? null : n });
  };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));
  for (const sw of fmtRefs.swatches) sw.addEventListener('click', () => update({ color: sw.dataset.color }));
  picker.addEventListener('input', () => update({ color: picker.value }));
  for (const b of styleBtns) b.addEventListener('click', () => update({ [b.dataset.key]: !open.fmt?.memo.format?.[b.dataset.key] }));
  reset.addEventListener('click', () => {
    const cur = open.fmt;
    if (!cur) return;
    cur.memo.format = undefined;
    applyMemoFormat(cur.parts.body, undefined);
    cur.onChange();
    syncFormatPop(undefined);
  });
}

function syncFormatPop(format = {}) {
  const f = format || {};
  fmtRefs.fontSel.value = f.font || '';
  fmtRefs.sizeSel.value = String(f.size || DEFAULT_SIZE);
  for (const sw of fmtRefs.swatches) sw.setAttribute('aria-pressed', String((f.color || '') === sw.dataset.color));
  if (f.color) fmtRefs.picker.value = f.color;
  for (const b of fmtRefs.styleBtns) b.setAttribute('aria-pressed', String(Boolean(f[b.dataset.key])));
}

/** 서식 버튼: 열려 있으면 닫고, 아니면 이 메모의 서식 창을 버튼 밑에 */
export function toggleFormat(memo, parts, anchor, onChange) {
  setupGlobal();
  if (!fmtPop) buildFormatPop();
  if (open.fmt?.anchor === anchor) { close('fmt'); return; }
  close('fmt');
  close('emoji');
  open.fmt = { pop: fmtPop, anchor, memo, parts, onChange };
  syncFormatPop(memo.format);
  anchor.setAttribute('aria-expanded', 'true');
  place(fmtPop, anchor);
  fmtRefs.fontSel.focus({ preventScroll: true });
}

/* ───────── 이모지 창 ───────── */

let emojiPop = null;
const emojiRefs = {};
let recent = [];
let tab = '';
/** 칸마다 마지막 커서 자리 — 이모지 버튼을 누르는 순간 칸에서 포커스가 빠져도 그 자리에 넣으려고 */
const carets = new WeakMap();

/** 제목 · 내용 칸의 커서 자리를 기억하고, 이모지 창이 열려 있으면 누른 칸을 넣을 곳으로 (memo.js가 카드마다 부름) */
export function trackCaret(memo, parts) {
  for (const [field, target] of [[parts.title, 'title'], [parts.body, 'body']]) {
    const remember = () => carets.set(field, { start: field.selectionStart ?? field.value.length, end: field.selectionEnd ?? field.value.length });
    for (const type of ['keyup', 'mouseup', 'select', 'input', 'focus']) field.addEventListener(type, remember);
    // 칸을 누르거나(포커스) 키보드로 들어오면 넣을 곳이 그 칸으로
    const pick = () => { if (open.emoji?.memo.id === memo.id) setTarget(target); };
    field.addEventListener('focus', pick);
    field.addEventListener('pointerdown', pick);
  }
}

function setTarget(target) {
  if (!open.emoji) return;
  open.emoji.target = target;
  for (const b of emojiRefs.targets) b.setAttribute('aria-pressed', String(b.dataset.target === target));
}

function buildEmojiPop() {
  const targets = [['title', '제목'], ['body', '내용']].map(([t, name]) => el('button', { class: 'mt-target', type: 'button', 'aria-pressed': 'false', dataset: { target: t } }, name));
  const tabs = el('div', { class: 'mt-tabs', role: 'tablist', 'aria-label': '이모지 분류' });
  const grid = el('div', { class: 'mt-grid', role: 'tabpanel' });
  const note = el('p', { class: 'mt-note', role: 'status' });
  // 닫기: 내용 버튼 오른쪽 끝 (사용자 결정, 2026-12-11)
  const closeBtn = el('button', { class: 'mt-close', type: 'button', 'aria-label': '이모지 창 닫기', title: '닫기' }, '✕');
  closeBtn.addEventListener('click', () => close('emoji', { focus: true }));
  emojiPop = el('div', { class: 'memo-tool-pop memo-emoji-pop', id: 'memo-emoji-pop', role: 'dialog', 'aria-label': '이모지', hidden: '' },
    el('div', { class: 'mt-target-row' }, el('span', { class: 'mt-label' }, '넣을 곳'), el('div', { class: 'mt-seg' }, ...targets), closeBtn),
    tabs, grid, note);
  document.body.append(emojiPop);
  Object.assign(emojiRefs, { targets, tabs, grid, note });

  for (const b of targets) {
    b.addEventListener('click', () => {
      setTarget(b.dataset.target);
      const field = b.dataset.target === 'title' ? open.emoji.parts.title : open.emoji.parts.body;
      const at = carets.get(field);
      field.focus({ preventScroll: true });
      if (at) field.setSelectionRange(at.start, at.end);
    });
  }
  // 이모지를 누르는 동안 칸의 포커스 · 선택이 풀리지 않게
  grid.addEventListener('mousedown', (e) => { if (e.target.closest('.mt-emoji')) e.preventDefault(); });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.mt-emoji');
    if (b) insertEmoji(b.textContent);
  });
}

function drawTabs() {
  const groups = [...(recent.length ? [{ id: 'recent', name: '최근 사용', icon: '🕘' }] : []), ...EMOJI_GROUPS];
  if (!groups.some((g) => g.id === tab)) tab = groups[0].id;
  emojiRefs.tabs.replaceChildren(...groups.map((g) => {
    const b = el('button', { class: 'mt-tab', type: 'button', role: 'tab', 'aria-selected': String(g.id === tab), 'aria-label': g.name, title: g.name }, g.icon);
    b.addEventListener('click', () => { tab = g.id; drawTabs(); drawGrid(); });
    return b;
  }));
}

function drawGrid() {
  const items = tab === 'recent' ? recent : EMOJI_GROUPS.find((g) => g.id === tab)?.items || [];
  emojiRefs.grid.replaceChildren(...items.map((ch) => el('button', { class: 'mt-emoji', type: 'button', title: ch }, ch)));
  emojiRefs.grid.scrollTop = 0;
}

function flashNote(text) {
  emojiRefs.note.textContent = text;
  clearTimeout(flashNote.timer);
  flashNote.timer = setTimeout(() => { emojiRefs.note.textContent = ''; }, 1800);
}

function insertEmoji(ch) {
  const cur = open.emoji;
  if (!cur) return;
  const field = cur.target === 'title' ? cur.parts.title : cur.parts.body;
  const at = carets.get(field) || { start: field.value.length, end: field.value.length };
  const start = Math.min(at.start, field.value.length);
  const end = Math.min(at.end, field.value.length);
  const max = Number(field.getAttribute('maxlength')) || Infinity;
  if (field.value.length - (end - start) + ch.length > max) {
    flashNote(cur.target === 'title' ? '제목은 40자까지예요' : '내용은 5,000자까지예요');
    return;
  }
  field.focus({ preventScroll: true });
  field.setRangeText(ch, start, end, 'end');
  carets.set(field, { start: field.selectionStart, end: field.selectionEnd });
  field.dispatchEvent(new Event('input', { bubbles: true })); // memo.js가 저장
  remember(ch);
}

function remember(ch) {
  recent = [ch, ...recent.filter((x) => x !== ch)].slice(0, RECENT_EMOJI_MAX);
  setValue(KEYS.MEMO_RECENT_EMOJIS, recent);
  if (tab !== 'recent') drawTabs(); // 처음 쓴 이모지면 "최근 사용" 탭이 생긴다 (보던 목록은 그대로)
}

/** 이모지 버튼: 열려 있으면 닫고, 아니면 이 메모의 이모지 창을 버튼 위(자리가 없으면 밑)에 */
export async function toggleEmoji(memo, parts, anchor) {
  setupGlobal();
  if (!emojiPop) {
    buildEmojiPop();
    recent = (await getValue(KEYS.MEMO_RECENT_EMOJIS, [])) || [];
  }
  if (open.emoji?.anchor === anchor) { close('emoji'); return; }
  close('emoji');
  close('fmt');
  // 넣을 곳: 마지막으로 커서가 있던 칸 (제목에만 있었으면 제목, 아니면 내용)
  const target = document.activeElement === parts.title || (carets.has(parts.title) && !carets.has(parts.body)) ? 'title' : 'body';
  open.emoji = { pop: emojiPop, anchor, memo, parts, target };
  setTarget(target);
  drawTabs();
  drawGrid();
  emojiRefs.note.textContent = '';
  anchor.setAttribute('aria-expanded', 'true');
  place(emojiPop, anchor);
}

