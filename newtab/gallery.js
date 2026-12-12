// 즐겨찾기 • 북마크 (prd.md F10): 내 바로가기와 즐겨찾기를 금테 카드로 만들어
// 보는 사람을 둘러싼 구체 안쪽 면에 붙여 놓고, 끌어서 둘러보는 장면.
// (처음 만든 Moment 방식 — garcy.studio/#/moment 효과, 사용자 결정 2026-12-05)
//
// 3D는 CSS 3D로 한다. 카드마다 rotateY(θ) rotateX(φ) translateZ(-R)로 구 안쪽 면에 붙이고,
// 세계(world) 전체를 시선 방향만큼 돌린다. 보는 사람은 구의 한가운데 있다.
// 카메라 뒤 · 옆 카드는 매 프레임 숨기고, 가장자리로 갈수록 흐리게 한다.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { getGalleryItems, onBookmarksChanged, removeBookmark } from '../lib/bookmarks.js';
import { faviconUrl, titleFromUrl, getFolderOrder, saveFolderOrder, removeCategory } from '../lib/shortcuts.js';
import { KEYS } from '../lib/storage.js';
import { openShortcutDialog } from './shortcuts-view.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;

const R = 1000;                    // 구 반지름 (px)
const PITCH_LIMIT = 0.95;          // 위아래로 볼 수 있는 한계 (라디안)
const LIMIT_SLACK = 0.15;          // 끌 때 한계를 이만큼 넘겼다가 놓으면 되돌아온다 (좌우 · 위아래 같은 느낌)
const MIN_YAW = 0.12;              // 카드가 한 장뿐이어도 이만큼은 움직인다 (아예 굳어 보이지 않게)
const CARD_W = 200;
const CARD_H = 260;
const AUTO_SPIN = -0.0011;         // 가만히 있을 때 저절로 도는 속도 (60fps 한 프레임당 라디안)
const IDLE_MS = 2500;              // 마지막 조작 뒤 이만큼 지나면 저절로 돈다
const CLOSE_MS = 450;
const DRAG_MOVE = 6;               // 이만큼 넘게 움직이면 끌기 (클릭으로 보지 않음)
const SENS = 0.0016;               // 끌기 1px당 회전 (라디안) — 0.0032는 너무 휙휙 돌아 절반으로 (사용자 결정, 2026-12-11)
const WHEEL_OPEN_DISTANCE = 80;    // 새 탭에서 휠을 이만큼 내리면 펼친다

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const view = {
  yaw: 0, pitch: 0,
  vYaw: 0, vPitch: 0,
  zoom: 0, zoomTarget: 0,
  target: null,                    // { yaw, pitch } — 검색한 카드 쪽으로 시선을 옮기는 중
  lastInput: 0,
};

const state = {
  open: false,
  closing: false,
  items: [],
  sample: false,
  total: 0,
  categories: [],                  // 내가 만든 카테고리 (비어 있어도 폴더 버튼을 보여 준다)
  folderOrder: [],                 // 끌어서 바꾼 폴더 순서
  folder: '__all__',
  cards: [],                       // { el, item, theta, phi, dx, dy, dz, visible, op, match }
  perspective: 800,
  yawLimit: null,                  // { min, max } — 좌우로 볼 수 있는 한계 = 양쪽 끝 카드 (null = 한 바퀴를 다 채워 끝이 없음)
  spinDir: 1,
  raf: 0,
  last: 0,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/** 주소마다 늘 같은 색 (카드 위쪽 띠 · 깊이 흩뜨리기) */
function hueOf(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) | 0;
  return ((h % 360) + 360) % 360;
}

/* ───────── 구 표면 격자 ───────── */

/**
 * 카드 크기 scale로 구 안쪽에 줄마다 자리를 만든다.
 * 줄 번호 i: 0 = 가운데, 음수 = 위, 양수 = 아래 (rotateX가 양수면 아래로 간다).
 * 줄 안의 자리는 가운데에서 가까운 순서(같으면 오른쪽 먼저)로 정렬해 둔다.
 */
function makeRows(scale) {
  const W = CARD_W * scale;
  const H = CARD_H * scale;
  const gapX = 54 * scale;
  const gapY = 46 * scale;
  const dPhi = (H + gapY) / R;
  const maxRow = Math.floor((62 * Math.PI / 180) / dPhi);  // 위아래 62°까지만 — 더 가면 카드가 심하게 눕는다
  const rows = new Map();
  for (let i = -maxRow; i <= maxRow; i++) {
    const phi = i * dPhi;
    const cols = Math.max(1, Math.floor((TAU * R * Math.cos(phi)) / (W + gapX)));
    const offset = (Math.abs(i) % 2) * 0.5;                 // 줄마다 반 칸씩 엇갈려 벽돌처럼 (위아래 줄은 가운데에 2장)
    const slots = [];
    for (let j = 0; j < cols; j++) {
      let theta = ((j + offset) / cols) * TAU;
      if (theta > Math.PI) theta -= TAU;
      slots.push({ theta, phi });
    }
    // rotateY가 양수면 왼쪽이라 θ가 작은(음수) 쪽이 오른쪽. 반올림해 비교해야 ±같은 거리가 같다고 본다
    const dist = (s) => Math.round(Math.abs(s.theta) * 1e6);
    slots.sort((a, b) => dist(a) - dist(b) || a.theta - b.theta);
    rows.set(i, slots);
  }
  return { rows, maxRow, W, H, capacity: [...rows.values()].reduce((n, r) => n + r.length, 0) };
}

/**
 * 카드 n장을 붙일 자리 순서 (prd.md F10 "구체 채우기", 사용자 결정 2026-12-05):
 * 가운데 줄 3장 → 위 줄 2장 → 아래 줄 2장 → 그다음부터 가운데 · 위 · 아래 한 장씩.
 * 세 줄이 다 차면 그 위 · 아래 줄을 더해 같은 순서로 돈다. 같은 카드는 되풀이하지 않는다.
 */
function fillOrder({ rows, maxRow }, n) {
  const used = new Map([...rows.keys()].map((i) => [i, 0]));
  const out = [];
  const take = (i, count) => {
    const row = rows.get(i);
    while (row && count-- > 0 && out.length < n && used.get(i) < row.length) {
      out.push(row[used.get(i)]);
      used.set(i, used.get(i) + 1);
    }
  };
  take(0, 3);
  take(-1, 2);
  take(1, 2);
  let depth = 1;                                            // 지금 돌고 있는 줄: 가운데 ± depth
  while (out.length < n) {
    const cycle = [0];
    for (let d = 1; d <= depth; d++) cycle.push(-d, d);
    const before = out.length;
    for (const i of cycle) take(i, 1);
    if (out.length === before) {                            // 지금 줄들이 다 찼으면 바깥 줄을 더한다
      if (depth >= maxRow) break;
      depth += 1;
    }
  }
  return out;
}

/**
 * 좌우로 돌 수 있는 범위: 가로로 가장 끝에 있는 카드가 정면에 올 때까지 (사용자 결정, 2026-12-12).
 * 카드가 한 바퀴를 다 채우면 끝 카드가 없으므로 null — 계속 돌 수 있다.
 */
function yawLimitOf(slots, cell) {
  const thetas = slots.map((s) => s.theta);
  const right = Math.min(...thetas);                        // θ가 음수면 오른쪽
  const left = Math.max(...thetas);
  if (TAU - (left - right) < cell * 1.25) return null;      // 양 끝 사이에 빈칸이 없으면 이어진 것
  return { min: Math.min(-left, -MIN_YAW), max: Math.max(-right, MIN_YAW) };   // 시선 yaw = -카드 θ
}

/** 카드 n장이 들어가는 가장 큰 카드 크기 */
function pickLayout(n) {
  let layout = makeRows(0.5);
  for (let s = 1; s >= 0.5; s -= 0.05) {
    const l = makeRows(s);
    if (l.capacity >= n) { layout = l; break; }
  }
  const slots = fillOrder(layout, n);
  return { slots, W: layout.W, H: layout.H, yawLimit: yawLimitOf(slots, TAU / layout.rows.get(0).length) };
}

/** rotateY(θ) rotateX(φ) translateZ(-1)이 가리키는 방향 (카드가 앞에 있는지 계산용) */
function cardDirection(theta, phi) {
  return { dx: -Math.cos(phi) * Math.sin(theta), dy: Math.sin(phi), dz: -Math.cos(phi) * Math.cos(theta) };
}

/* ───────── 카드 만들기 ───────── */

function cardFor(item, slot, W, H, order, total) {
  const host = titleFromUrl(item.url);
  const letter = (host.match(/[a-z0-9가-힣]/i) || ['◆'])[0].toUpperCase();
  const img = el('img', { src: faviconUrl(item.url), alt: '', width: '26', height: '26', draggable: 'false' });
  const icon = el('span', { class: 'oc-gem' }, img);
  img.addEventListener('error', () => img.replaceWith(el('span', { class: 'oc-letter' }, letter)), { once: true });

  // 같은 깊이에 딱 붙어 있으면 밋밋해서 주소마다 조금씩 앞뒤로 흩뜨린다
  const jitter = (hueOf(item.url + order) % 90) - 45;
  const card = el('div', {
    class: 'oc',
    style: [
      `--w: ${W.toFixed(1)}px`, `--h: ${H.toFixed(1)}px`, `--hue: ${hueOf(host)}`,
      `--delay: ${reduced ? 0 : ((order / total) * 0.9).toFixed(3)}s`,
      `transform: rotateY(${slot.theta}rad) rotateX(${slot.phi}rad) translateZ(${-(R + jitter)}px)`,
    ].join('; '),
  },
  el('div', { class: 'oc-body' },
    // 일반 링크로 두어야 가운데 클릭 · Ctrl+클릭으로 새 탭에서 열 수 있다
    el('a', { class: 'oc-inner', href: item.url, title: `${item.title}\n${item.url}`, draggable: 'false' },
      el('span', { class: 'oc-glyph', 'aria-hidden': 'true' }, el('span', {}, letter)),
      el('span', { class: 'oc-band', 'aria-hidden': 'true' }),
      icon,
      el('span', { class: 'oc-title' }, item.title),
      el('span', { class: 'oc-host' }, host),
      item.folder && el('span', { class: 'oc-folder' }, item.folder)),
    // 바로가기 카드만: ⋯ = 이름·주소 수정 · 삭제 (prd.md F7)
    item.shortcut && el('button', {
      class: 'oc-edit',
      type: 'button',
      title: '바로가기 수정',
      'aria-label': `${item.title} 바로가기 수정`,
      onclick: (e) => {
        e.preventDefault();
        if (moved > DRAG_MOVE) return;
        openShortcutDialog(item.shortcut);
      },
    }, '⋯'),
    // 즐겨찾기 카드만: 왼쪽 위 삭제 버튼 → 확인 창 → 크롬 북마크에서 지움 (prd.md F10, 사용자 결정 2026-12-08)
    item.bookmark && el('button', {
      class: 'oc-edit oc-delete',
      type: 'button',
      title: '즐겨찾기 삭제',
      'aria-label': `${item.title} 즐겨찾기 삭제`,
      onclick: (e) => {
        e.preventDefault();
        if (moved > DRAG_MOVE) return;
        askDeleteBookmark(item);
      },
    }, trashIcon())));
  return card;
}

/** 휴지통 아이콘 (글자색을 따라감) */
function trashIcon() {
  const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  return svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svgEl('path', { ...line, d: 'M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6' }));
}

/* ───────── 즐겨찾기 삭제: 확인 창 → 지움 → 알림 ───────── */

const TOAST_MS = 2000;
let toastTimer = 0;

/** "이 즐겨찾기를 삭제하시겠습니까?" — 확인이면 true */
function confirmBookmarkDelete(title) {
  const dialog = $('bookmark-confirm');
  $('bookmark-confirm-title').textContent = title;
  return new Promise((resolve) => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.showModal();
    dialog.querySelector('[value="cancel"]').focus(); // 실수로 Enter를 눌러도 지워지지 않게
  });
}

async function askDeleteBookmark(item) {
  if (!(await confirmBookmarkDelete(item.title))) return;
  try {
    await removeBookmark(item.bookmark);
  } catch {
    return; // 이미 다른 곳에서 지워졌으면 onRemoved로 장면이 다시 그려진다
  }
  showBookmarkToast(); // 장면은 bookmarks.onRemoved → reload()로 바로 바뀐다
}

function setupBookmarkDelete() {
  const dialog = $('bookmark-confirm');
  // 확인 창 바깥(어두운 배경)을 누르면 취소
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close('cancel'); });
  // 확인 창 안 Esc가 즐겨찾기 화면까지 닫지 않게 (창만 닫힘)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  $('bookmark-toast').addEventListener('click', hideBookmarkToast);
}
function showBookmarkToast() {
  const toast = $('bookmark-toast');
  clearTimeout(toastTimer);
  toast.hidden = false;
  requestAnimationFrame(() => toast.classList.add('show'));
  toastTimer = setTimeout(hideBookmarkToast, TOAST_MS);
}
function hideBookmarkToast() {
  const toast = $('bookmark-toast');
  clearTimeout(toastTimer);
  toast.classList.remove('show');
  toastTimer = setTimeout(() => { toast.hidden = true; }, 250);
}

function visibleItems() {
  return state.folder === '__all__' ? state.items : state.items.filter((i) => i.folder === state.folder);
}

/** 카드를 처음부터 다시 붙인다 (날아오는 등장도 처음부터) */
function build() {
  const list = visibleItems();
  const world = $('orbit-cards');
  state.cards = [];
  // 제목 · 개수 표기는 두지 않는다 (사용자 결정, 2026-12-05) — 빈 폴더일 때만 안내
  showEmpty(list.length ? '' : '이 폴더에는 카드가 없어요.');
  if (!list.length) { replaceChildren(world); return; }

  const { slots, W, H, yawLimit } = pickLayout(list.length);
  state.yawLimit = yawLimit;
  // 여러 바퀴 돈 뒤 카드가 적은 폴더를 고르면 그 바퀴만큼 되감기지 않게 한 바퀴 안의 각도로 바꾼다
  if (yawLimit) view.yaw -= Math.round(view.yaw / TAU) * TAU;
  const frag = document.createDocumentFragment();
  slots.forEach((slot, i) => {
    const item = list[i];
    const node = cardFor(item, slot, W, H, i, slots.length);
    frag.append(node);
    state.cards.push({ el: node, item, theta: slot.theta, phi: slot.phi, ...cardDirection(slot.theta, slot.phi), visible: true, op: -1, match: true });
  });
  replaceChildren(world, frag);
  applySearch();
  // 다음 프레임에 .in을 붙여야 멀리서 날아오는 전환이 보인다
  requestAnimationFrame(() => requestAnimationFrame(() => state.cards.forEach((c) => c.el.classList.add('in'))));
}

function showEmpty(text) {
  $('orbit-empty').textContent = text;
  $('orbit-empty').hidden = !text;
}

/* ───────── 폴더 버튼: "전체"는 맨 왼쪽 고정, 나머지는 끌어서 순서 바꾸기 (prd.md F10) ───────── */

/** 폴더 이름들을 저장된 순서대로 (저장된 순서에 없는 새 폴더는 뒤에) */
function orderedFolders() {
  const names = [...new Set([...state.items.map((i) => i.folder).filter(Boolean), ...state.categories])];
  const rank = (n) => { const i = state.folderOrder.indexOf(n); return i < 0 ? Infinity : i; };
  return names.map((n, i) => ({ n, i })).sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i).map((x) => x.n);
}

function selectFolder(key) {
  state.folder = key;
  drawFolders();
  build();
}

function drawFolders() {
  const nav = $('orbit-folders');
  const names = orderedFolders();
  if (!names.includes(state.folder)) state.folder = '__all__';
  if (names.length < 2) { replaceChildren(nav); return; }
  const chip = (key, label, movable) => el('span', { class: `orbit-folder${movable ? ' movable' : ''}`, dataset: movable ? { folder: key } : {} },
    el('button', {
      type: 'button',
      class: 'orbit-folder-name',
      'aria-pressed': String(key === state.folder),
      title: movable ? '끌어서 순서 바꾸기' : '',
      onclick: () => { if (!folderDrag.justMoved) selectFolder(key); },
    }, label),
    // 내가 만든 카테고리만 지울 수 있다 (즐겨찾기 폴더는 읽기만)
    movable && state.categories.includes(key) && el('button', {
      type: 'button',
      class: 'orbit-folder-del',
      title: '카테고리 지우기',
      'aria-label': `${label} 카테고리 지우기`,
      onclick: () => removeCategory(key),
    }, '×'));
  replaceChildren(nav, chip('__all__', '전체', false), ...names.map((n) => chip(n, n, true)));
}

const folderDrag = { chip: null, startX: 0, baseLeft: 0, moved: false, justMoved: false };

function setupFolderDrag() {
  const nav = $('orbit-folders');
  nav.addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('.orbit-folder.movable');
    if (!chip || e.button !== 0 || e.target.closest('.orbit-folder-del')) return;
    Object.assign(folderDrag, { chip, startX: e.clientX, baseLeft: chip.offsetLeft, moved: false });
    // 여기서 바로 포인터를 잡으면 click이 버튼 대신 nav로 가서 폴더가 안 골라진다 → 실제로 끌기 시작할 때 잡는다
  });
  nav.addEventListener('pointermove', (e) => {
    const { chip } = folderDrag;
    if (!chip) return;
    if (!folderDrag.moved && Math.abs(e.clientX - folderDrag.startX) < 5) return;
    if (!folderDrag.moved) {
      folderDrag.moved = true;
      // 끄는 동안 버튼을 DOM에서 옮기므로 포인터는 옮기지 않는 목록(nav)이 잡는다
      nav.setPointerCapture(e.pointerId);
    }
    chip.classList.add('moving');
    // 포인터가 지나간 버튼의 가운데를 기준으로 자리를 바꾼다 ("전체"는 건드리지 않는다)
    const others = [...nav.querySelectorAll('.orbit-folder.movable')].filter((c) => c !== chip);
    const before = others.find((c) => { const r = c.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
    if (before ? chip.nextElementSibling !== before : nav.lastElementChild !== chip) nav.insertBefore(chip, before || null);
    chip.style.transform = `translateX(${e.clientX - folderDrag.startX - (chip.offsetLeft - folderDrag.baseLeft)}px)`;
  });
  const end = async () => {
    const { chip, moved } = folderDrag;
    if (!chip) return;
    folderDrag.chip = null;
    chip.classList.remove('moving');
    chip.style.transform = '';
    if (!moved) return;
    // 끌고 놓은 것은 폴더 고르기로 보지 않는다
    folderDrag.justMoved = true;
    setTimeout(() => { folderDrag.justMoved = false; }, 0);
    state.folderOrder = [...nav.querySelectorAll('.orbit-folder.movable')].map((c) => c.dataset.folder);
    await saveFolderOrder(state.folderOrder);
  };
  nav.addEventListener('pointerup', end);
  nav.addEventListener('pointercancel', end);
}

async function load() {
  const [{ items, sample, total, categories }, folderOrder] = await Promise.all([getGalleryItems(), getFolderOrder()]);
  state.items = items;
  state.sample = sample;
  state.total = total;
  state.categories = categories;
  state.folderOrder = folderOrder;
  $('orbit-sample').hidden = !sample;
  drawFolders();
  build();
}

/* ───────── 검색 ───────── */

/** 지금 시선에서 카드가 얼마나 정면에 있는지 (1 = 정면, 0 이하 = 옆 · 뒤) */
function frontness(c) {
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  const z1 = -c.dx * sy + c.dz * cy;
  return -(c.dy * sp + z1 * cp);
}

function applySearch() {
  const q = $('orbit-search-input').value.trim().toLowerCase();
  $('orbit').classList.toggle('searching', Boolean(q));
  let best = null;
  const hitItems = new Set();
  for (const c of state.cards) {
    c.match = !q || `${c.item.title} ${c.item.url} ${c.item.folder}`.toLowerCase().includes(q);
    c.el.classList.toggle('dim', Boolean(q) && !c.match);
    c.el.classList.toggle('hit', Boolean(q) && c.match);
    if (q && c.match) {
      hitItems.add(c.item.id);
      if (!best || frontness(c) > frontness(best)) best = c;
    }
  }
  if (best) lookAt(best);
  // 개수는 보여 주지 않고, 맞는 카드가 없을 때만 안내
  if (q) showEmpty(hitItems.size ? '' : '찾는 카드가 없어요');
  else showEmpty(state.cards.length ? '' : '이 폴더에는 카드가 없어요.');
  return best;
}

/** 이 카드를 정면으로 보도록 시선을 옮긴다 (가까운 쪽으로 돈다) */
function lookAt(c) {
  let yaw = -c.theta;
  // 한계가 있으면 빈 뒤쪽으로 돌아가지 않고 카드가 있는 쪽으로만 돈다
  if (!state.yawLimit) {
    while (yaw - view.yaw > Math.PI) yaw -= TAU;
    while (yaw - view.yaw < -Math.PI) yaw += TAU;
  }
  view.target = { yaw, pitch: -c.phi };
  view.vYaw = 0;
  view.vPitch = 0;
}

/* ───────── 그리기 ───────── */

function resize() {
  state.perspective = Math.round(Math.max(620, Math.min(1000, innerWidth * 0.5)));
  $('orbit-stage').style.perspective = `${state.perspective}px`;
}

function frame(now) {
  const dt = Math.min(3, (now - state.last) / 16.667);
  state.last = now;
  const idle = now - view.lastInput > IDLE_MS;
  const query = $('orbit-search-input').value.trim();

  if (view.target) {
    view.yaw += (view.target.yaw - view.yaw) * Math.min(1, 0.09 * dt);
    view.pitch += (view.target.pitch - view.pitch) * Math.min(1, 0.09 * dt);
    if (Math.abs(view.target.yaw - view.yaw) < 1e-4 && Math.abs(view.target.pitch - view.pitch) < 1e-4) view.target = null;
  } else if (!dragging) {
    const limit = state.yawLimit;
    const friction = 0.92 ** dt; // 놓은 뒤 미끄러짐 — 0.94는 오래 돌아 조금 빨리 멈추게 (사용자 결정, 2026-12-11)
    view.vYaw *= friction;
    view.vPitch *= friction;
    // 가만히 두면 천천히 흐르듯 돌고, 위아래 시선은 가운데로 돌아온다
    if (!reduced && idle && !query) {
      // 끝이 있으면 끝 카드에 닿기 조금 전에 방향을 바꿔 오간다
      if (limit) {
        if (view.yaw > limit.max * 0.8) state.spinDir = 1;
        else if (view.yaw < limit.min * 0.8) state.spinDir = -1;
      }
      const spin = limit ? AUTO_SPIN * state.spinDir * 0.6 : AUTO_SPIN;
      view.vYaw += (spin - view.vYaw) * 0.02 * dt;
      view.vPitch += (-view.pitch * 0.004 - view.vPitch) * 0.02 * dt;
    }
    view.yaw += view.vYaw * dt;
    view.pitch += view.vPitch * dt;
    // 위아래 한계를 넘으면 부드럽게 되돌아온다
    if (Math.abs(view.pitch) > PITCH_LIMIT) {
      view.pitch += (Math.sign(view.pitch) * PITCH_LIMIT - view.pitch) * 0.15 * dt;
      view.vPitch *= 0.5;
    }
    // 좌우도 같게 — 끝 카드를 지나치면 그 카드가 정면인 자리로 (관성 · 휠 · 방향키 모두)
    if (limit && (view.yaw < limit.min || view.yaw > limit.max)) {
      view.yaw += (clamp(view.yaw, limit.min, limit.max) - view.yaw) * 0.15 * dt;
      view.vYaw *= 0.5;
    }
  }

  view.zoom += (view.zoomTarget - view.zoom) * Math.min(1, 0.1 * dt);
  $('orbit-cards').style.transform =
    `translateZ(${state.perspective - view.zoom}px) rotateX(${view.pitch}rad) rotateY(${view.yaw}rad)`;

  // 카메라 뒤 · 옆 카드는 숨기고, 가장자리로 갈수록 흐리게
  for (const c of state.cards) {
    const f = frontness(c);
    const show = f > 0.02 && view.zoom + R * f > 160;
    if (show !== c.visible) {
      c.visible = show;
      c.el.style.visibility = show ? '' : 'hidden';
    }
    if (show) {
      const op = Math.round(smooth(0.02, 0.5, f) * 100) / 100;
      if (op !== c.op) { c.op = op; c.el.style.opacity = op; }
    }
  }

  if (state.closing && now - state.closingAt >= (reduced ? 0 : CLOSE_MS)) {
    finishClose();
    return;
  }
  state.raf = requestAnimationFrame(frame);
}

/* ───────── 열기 · 닫기 ───────── */

let inertTargets = [];

export async function openGallery() {
  if (state.open) return;
  state.open = true;
  state.closing = false;
  state.folder = '__all__';           // 열 때마다 전체부터, 처음 방향에서
  Object.assign(view, { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, zoom: 0, zoomTarget: 0, target: null, lastInput: performance.now() });
  const overlay = $('orbit');
  overlay.hidden = false;
  document.documentElement.classList.add('orbit-mode');
  // 뒤쪽 화면은 Tab으로 가지 않게 잠근다 (바로가기 창 <dialog>는 즐겨찾기 화면 위에서 열려야 하니 제외)
  inertTargets = [...document.body.children].filter((n) => n !== overlay && !n.matches('.bg, script, dialog') && !n.inert);
  inertTargets.forEach((n) => { n.inert = true; });

  resize();
  await load();
  requestAnimationFrame(() => overlay.classList.add('show'));
  state.last = performance.now();
  cancelAnimationFrame(state.raf);
  state.raf = requestAnimationFrame(frame);
  $('orbit-search-input').focus({ preventScroll: true });
}

export function closeGallery() {
  if (!state.open || state.closing) return;
  state.closing = true;
  state.closingAt = performance.now();
  $('orbit').classList.remove('show');
  document.documentElement.classList.remove('orbit-mode');
}

function finishClose() {
  cancelAnimationFrame(state.raf);
  state.open = false;
  state.closing = false;
  $('orbit').hidden = true;
  $('orbit-search-input').value = '';
  $('orbit').classList.remove('searching');
  inertTargets.forEach((n) => { n.inert = false; });
  inertTargets = [];
  state.cards = [];
  replaceChildren($('orbit-cards'));
  $('orbit-open')?.focus({ preventScroll: true });
}

/* ───────── 입력 ───────── */

let dragging = false;
let moved = 0;
let px = 0;
let py = 0;
let pt = 0;

function setupPointer() {
  const stage = $('orbit-stage');
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = 0;
    px = e.clientX; py = e.clientY; pt = performance.now();
    view.target = null;
    view.vYaw = 0;
    view.vPitch = 0;
    view.lastInput = pt;
  });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    const frames = Math.max(1, (now - pt) / 16.667);
    px = e.clientX; py = e.clientY; pt = now;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > DRAG_MOVE) $('orbit').classList.add('dragging');
    view.yaw -= dx * SENS;
    if (state.yawLimit) view.yaw = clamp(view.yaw, state.yawLimit.min - LIMIT_SLACK, state.yawLimit.max + LIMIT_SLACK);
    view.pitch = clamp(view.pitch + dy * SENS, -PITCH_LIMIT - LIMIT_SLACK, PITCH_LIMIT + LIMIT_SLACK);
    view.vYaw = view.vYaw * 0.6 + (-dx * SENS / frames) * 0.4;
    view.vPitch = view.vPitch * 0.6 + (dy * SENS / frames) * 0.4;
    view.lastInput = now;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (performance.now() - pt > 80) { view.vYaw = 0; view.vPitch = 0; }   // 멈췄다 놓으면 관성 없음
    // 카드를 잡고 끌면 그 링크에 포커스가 남아 Enter가 사이트를 열어 버리므로 뗀다 (Enter = 카드 검색칸)
    if (moved > DRAG_MOVE && $('orbit-cards').contains(document.activeElement)) document.activeElement.blur();
    requestAnimationFrame(() => $('orbit').classList.remove('dragging'));
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);

  // 끌다가 놓은 것은 링크 클릭으로 보지 않는다
  $('orbit-cards').addEventListener('click', (e) => {
    if (moved > DRAG_MOVE) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    view.target = null;
    view.lastInput = performance.now();
    if (e.shiftKey) return;   // Shift+휠은 열고 닫기 (setupWheelOpen) — 위아래 둘러보기는 끌기 · 방향키로
    if (e.ctrlKey) {
      view.zoomTarget = clamp(view.zoomTarget + e.deltaY * 0.8, -380, 360);   // Ctrl+휠 = 앞뒤로 다가가기
    } else {
      view.vYaw += -(e.deltaX || 0) * 0.00012 - e.deltaY * 0.00009;
    }
  }, { passive: false });
}

function setupKeys() {
  // 캡처 단계에서 받아 패널 · 검색창의 Esc 처리보다 먼저 즐겨찾기 화면을 닫는다
  document.addEventListener('keydown', (e) => {
    if (!state.open) return;
    if (document.querySelector('dialog[open]')) return;   // 바로가기 창이 열려 있으면 그 창이 키를 받는다
    const input = $('orbit-search-input');
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (input.value) { input.value = ''; applySearch(); } else closeGallery();
      return;
    }
    const typing = document.activeElement === input;
    const step = 0.012;
    const turns = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    // 검색칸에 글자가 있을 때 ←/→는 글자 사이를 움직이게 둔다
    const editingText = typing && input.value && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
    if (turns[e.key] && !editingText) {
      view.target = null;
      view.vYaw += turns[e.key][0];
      view.vPitch += turns[e.key][1];
      view.lastInput = performance.now();
      e.preventDefault();
      return;
    }
    if (typing) return;
    if (e.key === 'Enter' && !document.activeElement.closest('a, button, input')) {
      input.focus();   // Enter = 카드 검색칸 (도움말 안내와 같게, 사용자 결정 2026-12-12) — Tab으로 고른 카드 · 버튼에서는 그대로 누르기
      e.preventDefault();
    } else if (e.key === 'Home') {
      view.target = { yaw: state.yawLimit ? 0 : Math.round(view.yaw / TAU) * TAU, pitch: 0 };
      view.zoomTarget = 0;
      e.preventDefault();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
      input.focus();   // 아무 글자나 치면 바로 검색칸으로
    }
  }, true);
}

function setupSearchBox() {
  const input = $('orbit-search-input');
  input.addEventListener('input', () => { view.lastInput = performance.now(); applySearch(); });
  $('orbit-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const best = applySearch();
    if (best && input.value.trim()) location.href = best.item.url;
  });
}

/**
 * Shift+휠 아래 = 새 탭 빈 곳에서 펼치기, 즐겨찾기 화면에서 Shift+휠 위 = 닫고 원래 화면으로 (사용자 결정, 2026-12-11 — 예전엔 그냥 휠 아래로 열었음)
 * Windows 크롬은 Shift를 누르면 휠 값이 deltaX로 오므로 둘 중 0이 아닌 쪽을 쓴다.
 */
function setupWheelOpen() {
  let acc = 0;
  let timer = 0;
  document.addEventListener('wheel', (e) => {
    if (!e.shiftKey || e.ctrlKey) { acc = 0; return; }
    const delta = e.deltaY || e.deltaX;
    if (state.open) {
      if (state.closing || document.querySelector('dialog[open]')) return;   // 바로가기 · 삭제 확인 창이 떠 있으면 그대로
      e.preventDefault();
      clearTimeout(timer);
      timer = setTimeout(() => { acc = 0; }, 400);
      acc = delta < 0 ? acc - delta : 0;
      if (acc >= WHEEL_OPEN_DISTANCE) { acc = 0; closeGallery(); }
      return;
    }
    // 패널 · 날씨 위젯 · 스티커 창 · Google 앱 창 위의 휠은 그 안의 스크롤로 둔다 (사용자 결정, 2026-12-10)
    if (e.target.closest('.panel, .weather, .search-suggest, dialog, .dock, .quick, #orbit, .sticker-dock, .gbar, .memo-tool-pop')) return;
    clearTimeout(timer);
    timer = setTimeout(() => { acc = 0; }, 400);
    acc = delta > 0 ? acc + delta : 0;
    if (acc >= WHEEL_OPEN_DISTANCE) {
      acc = 0;
      openGallery();
    }
  }, { passive: false });
}

/** 카드 목록을 다시 읽는다 — 지금 보던 방향은 그대로 두고 카드만 새로 붙인다 */
function reload() {
  if (state.open && !state.closing) load();
}

export function setupGallery() {
  $('orbit-open').addEventListener('click', openGallery);
  $('orbit-close').addEventListener('click', closeGallery);
  $('orbit-add').addEventListener('click', () => openShortcutDialog());
  setupFolderDrag();
  setupPointer();
  setupKeys();
  setupSearchBox();
  setupWheelOpen();
  setupBookmarkDelete();
  addEventListener('resize', () => { if (state.open) resize(); });
  onBookmarksChanged(reload);
  // 바로가기를 추가 · 수정 · 삭제하면 바로 반영
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[KEYS.SHORTCUTS] || changes[KEYS.SHORTCUT_CATEGORIES])) reload();
  });
}
