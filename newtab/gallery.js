// 별궤도 서고 (prd.md F10): 즐겨찾기를 금테 카드로 만들어 마법진 둘레의 기울어진 궤도 고리를 따라 돌게 한다.
//
// 3D는 CSS 3D 대신 직접 원근 계산을 한다.
// - 카드는 항상 정면을 봐야 하고(글자가 눕지 않게), 앞뒤 순서(z-index)와 흐림을 카드마다 정해야 해서
//   위치만 계산해 2D transform으로 놓는 편이 단순하고 가볍다.
// - 고리 선은 회전해도 모양이 같으므로 내려다보는 각도가 바뀔 때만 다시 그린다.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { getGalleryItems, onBookmarksChanged, MAX_GALLERY_ITEMS } from '../lib/bookmarks.js';
import { faviconUrl, titleFromUrl } from '../lib/shortcuts.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const CAMERA = 2400;                 // 카메라와 중심 사이 거리 — 작을수록 앞뒤 크기 차이가 커진다
const RING_BASE = 430;               // 안쪽 고리 반지름 (월드 단위)
const RING_STEP = 175;
// 고리마다 기울기(inc)와 기운 방향(node)을 다르게 해서 천구의처럼 겹쳐 보이게 한다
const RING_TILTS = [
  { inc: 0, node: 0 },
  { inc: 9, node: 38 },
  { inc: -8, node: -32 },
];
const CARD_W = 132;
const CARD_H = 176;
const CARD_GAP = 1.34;               // 카드 너비의 몇 배마다 한 장
const PITCH_MIN = 12 * DEG;
const PITCH_MAX = 30 * DEG;   // 더 기울이면 화면에 맞추느라 고리가 너무 작아진다
const PITCH_DEFAULT = 20 * DEG;
const DRIFT = 0.0018;                // 안쪽 고리 자동 회전 (60fps 한 프레임당 라디안)
const OPEN_MS = 1150;
const STAGGER_MS = 650;
const CLOSE_MS = 480;
const SPIRAL_TURN = 2.4;             // 나선 등장 때 감기는 각도 (라디안)
const SCENE_LIFT = 0.04;            // 화면 높이의 몇 %만큼 장면을 올릴지 (CSS .orbit-sigil top과 같게)
const SEARCH_ROOM = 90;             // 아래 검색칸이 차지하는 높이 (px)
const WHEEL_OPEN_DISTANCE = 80;      // 새 탭에서 휠을 이만큼 내리면 펼친다

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  open: false,
  closing: false,
  items: [],
  sample: false,
  total: 0,
  countText: '',
  folder: '__all__',
  rings: [],          // { r, inc, node, dir, speed, angle, count }
  cards: [],          // { el, item, ring, base, order, far, match }
  cardScale: 1,
  spin: 0,
  vSpin: 0,
  spinTarget: null,
  pitch: PITCH_DEFAULT,
  pitchDrawn: -1,
  fit: 1,
  offsetY: 0,         // 아래 검색칸에 앞쪽 카드가 덜 가리도록 장면 전체를 조금 올린다
  hoverEase: 1,
  hovering: false,
  openedAt: 0,
  closingAt: 0,
  raf: 0,
  last: 0,
};

const easeOut = (t) => 1 - (1 - t) ** 3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** 주소마다 늘 같은 색 (카드 위쪽 띠) */
function hueOf(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) | 0;
  return ((h % 360) + 360) % 360;
}

/* ───────── 고리 나누기 ───────── */

function ringCapacity(r, scale) {
  return Math.max(1, Math.floor((TAU * r) / (CARD_W * scale * CARD_GAP)));
}

/** 카드 n장을 안쪽 고리부터 채우되, 여러 고리를 쓰면 고리 크기에 비례해 고르게 나눈다 */
function planRings(n) {
  for (let scale = 1; scale >= 0.55; scale -= 0.05) {
    const caps = [];
    for (let k = 0; k < RING_TILTS.length; k++) {
      caps.push(ringCapacity(RING_BASE + k * RING_STEP, scale));
      if (caps.reduce((a, b) => a + b, 0) >= n) return { counts: spread(n, caps), scale };
    }
  }
  // 그래도 넘치면 가장 작은 카드로 고리에 겹치더라도 모두 놓는다
  const caps = RING_TILTS.map((_, k) => ringCapacity(RING_BASE + k * RING_STEP, 0.55));
  return { counts: spread(n, caps.map(() => Infinity), caps), scale: 0.55 };
}

function spread(n, caps, weights = caps) {
  const total = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map((w) => Math.floor((n * w) / total));
  let rest = n - counts.reduce((a, b) => a + b, 0);
  for (let k = 0; rest > 0; k = (k + 1) % counts.length) {
    if (counts[k] < caps[k]) { counts[k]++; rest--; }
  }
  return counts;
}

/* ───────── 원근 계산 ───────── */

/** 고리 위 각도 angle, 반지름 radius인 점 → 화면 좌표 (가운데 기준 px) */
function project(ring, angle, radius) {
  let x = radius * Math.cos(angle);
  let y = 0;
  let z = radius * Math.sin(angle);          // z+ = 보는 사람 쪽
  // 고리 기울기 (X축)
  const ci = Math.cos(ring.inc), si = Math.sin(ring.inc);
  [y, z] = [y * ci - z * si, y * si + z * ci];
  // 기운 방향 (Y축)
  const cn = Math.cos(ring.node), sn = Math.sin(ring.node);
  [x, z] = [x * cn + z * sn, -x * sn + z * cn];
  // 위에서 내려다보는 각도 — 먼 쪽이 화면 위로 올라간다
  const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
  const yv = y * cp - z * sp;
  const zv = y * sp + z * cp;
  const s = CAMERA / (CAMERA - zv);
  return { x: x * s * state.fit, y: -yv * s * state.fit + state.offsetY, z: zv, s };
}

/** 이 고리에서 가장 앞(보는 사람 쪽)에 오는 각도 */
function frontAngle(ring) {
  let best = 0;
  let bestZ = -Infinity;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const { z } = project(ring, a, ring.r);
    if (z > bestZ) { bestZ = z; best = a; }
  }
  return best;
}

function resize() {
  const rMax = state.rings.length ? state.rings[state.rings.length - 1].r : RING_BASE;
  // 가장 많이 내려다볼 때도 바깥 고리의 가장 앞 카드가 아래 검색칸 위에 오게 맞춘다
  // (앞쪽은 원근 때문에 sFront배 커지므로 그만큼 계산에 넣는다)
  const sFront = CAMERA / (CAMERA - rMax * Math.cos(PITCH_MAX));
  const room = innerHeight * (0.5 - SCENE_LIFT) - SEARCH_ROOM - CARD_H * 0.5 * sFront;
  const byHeight = room / (rMax * Math.sin(PITCH_MAX) * sFront);
  const byWidth = (innerWidth * 0.46) / (rMax + CARD_W * 0.5);
  state.fit = Math.max(0.2, Math.min(byWidth, byHeight));
  state.offsetY = -innerHeight * SCENE_LIFT;
  state.pitchDrawn = -1;
  const sigil = $('orbit-sigil');
  sigil.style.setProperty('--size', `${Math.round(RING_BASE * 1.32 * state.fit)}px`);
}

/* ───────── 카드 만들기 ───────── */

function cardFor(item) {
  const host = titleFromUrl(item.url);
  const letter = (host.match(/[a-z0-9가-힣]/i) || ['◆'])[0].toUpperCase();
  const img = el('img', { src: faviconUrl(item.url), alt: '', width: '26', height: '26', draggable: 'false' });
  const gem = el('span', { class: 'oc-gem' }, el('span', { class: 'oc-gem-in' }, img));
  img.addEventListener('error', () => img.replaceWith(el('span', { class: 'oc-letter' }, letter)), { once: true });

  return el('a', {
    class: 'oc',
    href: item.url,
    title: `${item.title}\n${item.url}`,
    draggable: 'false',
    style: `--hue: ${hueOf(host)}`,
  },
  el('span', { class: 'oc-inner' },
    el('span', { class: 'oc-band', 'aria-hidden': 'true' }),
    gem,
    el('span', { class: 'oc-title' }, item.title),
    el('span', { class: 'oc-host' }, host),
    item.folder && el('span', { class: 'oc-folder' }, item.folder)));
}

function visibleItems() {
  return state.folder === '__all__' ? state.items : state.items.filter((i) => i.folder === state.folder);
}

/** 카드와 고리를 처음부터 다시 놓는다 (나선 등장도 처음부터) */
function build() {
  const list = visibleItems();
  const { counts, scale } = planRings(list.length);
  state.cardScale = scale;
  state.rings = counts
    .map((count, k) => ({
      r: RING_BASE + k * RING_STEP,
      inc: RING_TILTS[k].inc * DEG,
      node: RING_TILTS[k].node * DEG,
      dir: k % 2 ? -1 : 1,                 // 고리마다 번갈아 반대 방향
      speed: 1 / Math.sqrt(k + 1),         // 바깥 고리일수록 느리게
      angle: 0,
      count,
    }))
    .filter((r) => r.count > 0);

  state.cards = [];
  const frag = document.createDocumentFragment();
  let i = 0;
  state.rings.forEach((ring, k) => {
    // 고리마다 시작 각도를 조금씩 엇갈려 카드가 한 줄로 겹치지 않게
    const offset = k * 0.37;
    for (let j = 0; j < ring.count; j++, i++) {
      const item = list[i];
      const node = cardFor(item);
      frag.append(node);
      state.cards.push({ el: node, item, ring: k, base: offset + (j / ring.count) * TAU, order: i, far: false, match: true });
    }
  });
  replaceChildren($('orbit-cards'), frag);
  $('orbit-cards').style.setProperty('--card-scale', scale);

  $('orbit-empty').hidden = list.length > 0;
  const more = state.total > MAX_GALLERY_ITEMS ? ` (전체 ${state.total}개 중 앞 ${MAX_GALLERY_ITEMS}개)` : '';
  state.countText = `${list.length}장${more}`;
  $('orbit-count').textContent = state.countText;

  state.openedAt = performance.now();
  state.spinTarget = null;
  resize();
  applySearch();
}

function drawFolders() {
  const nav = $('orbit-folders');
  const names = [...new Set(state.items.map((i) => i.folder).filter(Boolean))];
  if (!names.includes(state.folder)) state.folder = '__all__';
  if (names.length < 2) { replaceChildren(nav); return; }
  replaceChildren(nav, [['__all__', '전체'], ...names.map((n) => [n, n])].map(([key, label]) =>
    el('button', {
      type: 'button',
      'aria-pressed': String(key === state.folder),
      onclick: () => {
        state.folder = key;
        drawFolders();
        build();
      },
    }, label)));
}

async function load() {
  const { items, sample, total } = await getGalleryItems();
  state.items = items;
  state.sample = sample;
  state.total = total;
  $('orbit-sample').hidden = !sample;
  drawFolders();
  build();
}

/* ───────── 검색 ───────── */

function applySearch() {
  const q = $('orbit-search-input').value.trim().toLowerCase();
  $('orbit').classList.toggle('searching', Boolean(q));
  let best = null;
  let bestZ = -Infinity;
  let hits = 0;
  for (const c of state.cards) {
    c.match = !q || `${c.item.title} ${c.item.url} ${c.item.folder}`.toLowerCase().includes(q);
    c.el.classList.toggle('dim', Boolean(q) && !c.match);
    c.el.classList.toggle('hit', Boolean(q) && c.match);
    if (q && c.match) {
      hits++;
      const ring = state.rings[c.ring];
      const { z } = project(ring, c.base + ring.angle + state.spin, ring.r);
      if (z > bestZ) { bestZ = z; best = c; }
    }
  }
  if (best) bringToFront(best);
  $('orbit-count').textContent = q ? (hits ? `${hits}장 찾음` : '찾는 카드가 없어요') : state.countText;
  return best;
}

/** 이 카드가 고리의 가장 앞에 오도록 돌린다 */
function bringToFront(card) {
  const ring = state.rings[card.ring];
  const now = card.base + ring.angle + state.spin;
  state.spinTarget = state.spin + wrapAngle(frontAngle(ring) - now);
  state.vSpin = 0;
}

/* ───────── 그리기 ───────── */

/** 고리 선: 뒤쪽 반은 카드 뒤, 앞쪽 반은 카드 사이에 그린다 */
function drawRings() {
  const back = [];
  const front = [];
  for (const ring of state.rings) {
    let pathBack = '';
    let pathFront = '';
    let prev = null;
    for (let i = 0; i <= 96; i++) {
      const p = project(ring, (i / 96) * TAU, ring.r);
      const side = p.z < 0 ? 'back' : 'front';
      const cmd = prev === side ? 'L' : 'M';
      const seg = `${cmd}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      if (side === 'back') pathBack += seg; else pathFront += seg;
      prev = side;
    }
    back.push(svgEl('path', { d: pathBack }));
    front.push(svgEl('path', { d: pathFront }));
  }
  replaceChildren($('orbit-rings-back'), back);
  replaceChildren($('orbit-rings-front'), front);
  const box = `${-innerWidth / 2} ${-innerHeight / 2} ${innerWidth} ${innerHeight}`;
  $('orbit-rings-back').setAttribute('viewBox', box);
  $('orbit-rings-front').setAttribute('viewBox', box);
  state.pitchDrawn = state.pitch;
}

/** 카드 하나가 펼쳐진 정도 0~1 (나선 등장 · 닫힐 때 빨려 들어감) */
function unfold(card, now) {
  if (reduced) return state.closing ? 0 : 1;
  const delay = state.cards.length > 1 ? (card.order / (state.cards.length - 1)) * STAGGER_MS : 0;
  let e = easeOut(clamp((now - state.openedAt - delay) / OPEN_MS, 0, 1));
  if (state.closing) e = Math.min(e, 1 - easeOut(clamp((now - state.closingAt) / CLOSE_MS, 0, 1)));
  return e;
}

function frame(now) {
  const dt = Math.min(3, (now - state.last) / 16.667);
  state.last = now;
  const query = $('orbit-search-input').value.trim();

  // 자동 회전 — 마우스를 카드에 올리면 잡을 수 있게 천천히 멈춘다
  state.hoverEase += ((state.hovering ? 0.08 : 1) - state.hoverEase) * 0.1 * dt;
  if (!reduced && !dragging && !query) {
    for (const ring of state.rings) ring.angle += ring.dir * ring.speed * DRIFT * state.hoverEase * dt;
  }
  if (state.spinTarget !== null) {
    state.spin += (state.spinTarget - state.spin) * Math.min(1, 0.09 * dt);
    if (Math.abs(state.spinTarget - state.spin) < 1e-4) state.spinTarget = null;
  } else if (!dragging) {
    state.spin += state.vSpin * dt;
    state.vSpin *= 0.94 ** dt;
  }

  if (state.pitch !== state.pitchDrawn) drawRings();

  // 카드 크기는 고리 크기(fit)에 비례해야 간격이 유지된다
  const cardFit = Math.min(state.fit * 1.25, 1.15);
  for (const c of state.cards) {
    const ring = state.rings[c.ring];
    const e = unfold(c, now);
    const angle = c.base + ring.angle + state.spin - (1 - e) * SPIRAL_TURN * ring.dir;
    const p = project(ring, angle, ring.r * e);
    const depth = (p.z / ring.r + 1) / 2;    // 0 = 가장 뒤 · 1 = 가장 앞
    const scale = p.s * cardFit * (0.3 + 0.7 * e);
    c.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    c.el.style.zIndex = String(1000 + Math.round(p.z));
    c.el.style.opacity = ((0.38 + 0.62 * depth) * Math.min(1, e * 1.6)).toFixed(3);
    const far = depth < 0.28;
    if (far !== c.far) { c.far = far; c.el.classList.toggle('far', far); }
  }

  // 마법진: 고리 평면에 누워 있으므로 내려다보는 각도만큼 납작하게, 천천히 돈다
  const sigil = $('orbit-sigil');
  sigil.style.setProperty('--flat', Math.sin(state.pitch).toFixed(3));
  sigil.style.setProperty('--spin', `${(now / 1000) * (reduced ? 0 : 4) + (state.spin / DEG) * 0.4}deg`);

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
  state.folder = '__all__'; // 열 때마다 전체부터
  state.pitch = PITCH_DEFAULT;
  const overlay = $('orbit');
  overlay.hidden = false;
  document.documentElement.classList.add('orbit-open');
  // 뒤쪽 화면은 Tab으로 가지 않게 잠근다
  inertTargets = [...document.body.children].filter((n) => n !== overlay && !n.matches('.bg, script, dialog') && !n.inert);
  inertTargets.forEach((n) => { n.inert = true; });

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
  document.documentElement.classList.remove('orbit-open');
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
  replaceChildren($('orbit-cards'));
  $('orbit-open')?.focus({ preventScroll: true });
}

/* ───────── 입력 ───────── */

let dragging = false;
let moved = 0;
let px = 0;
let py = 0;
let pt = 0;
const DRAG_TURN = 0.0042;   // 끌기 1px당 회전 (라디안)
const DRAG_TILT = 0.0028;

function setupPointer() {
  const stage = $('orbit-stage');
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = 0;
    px = e.clientX; py = e.clientY; pt = performance.now();
    state.spinTarget = null;
    state.vSpin = 0;
  });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - px;
    const dy = e.clientY - py;
    const frames = Math.max(1, (now - pt) / 16.667);
    px = e.clientX; py = e.clientY; pt = now;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) $('orbit').classList.add('dragging');
    state.spin -= dx * DRAG_TURN;
    state.vSpin = state.vSpin * 0.5 + (-dx * DRAG_TURN / frames) * 0.5;
    state.pitch = clamp(state.pitch + dy * DRAG_TILT, PITCH_MIN, PITCH_MAX);
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (performance.now() - pt > 90) state.vSpin = 0;   // 멈췄다 놓으면 관성 없음
    requestAnimationFrame(() => $('orbit').classList.remove('dragging'));
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);

  // 끌다가 놓은 것은 링크 클릭으로 보지 않는다
  $('orbit-cards').addEventListener('click', (e) => {
    if (moved > 6) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // 카드 위에 마우스가 있으면 자동 회전을 늦춘다
  $('orbit-cards').addEventListener('pointerover', (e) => { state.hovering = Boolean(e.target.closest('.oc')); });
  $('orbit-cards').addEventListener('pointerleave', () => { state.hovering = false; });

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.spinTarget = null;
    state.vSpin -= (e.deltaY + e.deltaX) * 0.00009;
  }, { passive: false });

  $('orbit-sigil').addEventListener('click', () => { if (moved <= 6) closeGallery(); });
}

function setupKeys() {
  // 캡처 단계에서 받아 패널·검색창의 Esc 처리보다 먼저 갤러리를 닫는다
  document.addEventListener('keydown', (e) => {
    if (!state.open) return;
    const input = $('orbit-search-input');
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (input.value) { input.value = ''; applySearch(); } else closeGallery();
      return;
    }
    if (document.activeElement === input && !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    if (e.key === 'ArrowLeft') { state.spinTarget = null; state.vSpin += 0.02; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { state.spinTarget = null; state.vSpin -= 0.02; e.preventDefault(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') input.focus();
  }, true);
}

function setupSearchBox() {
  const input = $('orbit-search-input');
  input.addEventListener('input', applySearch);
  $('orbit-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const best = applySearch();
    if (best && input.value.trim()) location.href = best.item.url;
  });
}

/** 새 탭 빈 곳에서 휠을 아래로 내리면 펼친다 (패널·날씨 위젯 위의 휠은 제외) */
function setupWheelOpen() {
  let acc = 0;
  let timer = 0;
  document.addEventListener('wheel', (e) => {
    if (state.open || e.target.closest('.panel, .weather, .search-suggest, dialog, .dock, .quick, #orbit')) return;
    clearTimeout(timer);
    timer = setTimeout(() => { acc = 0; }, 400);
    acc = e.deltaY > 0 ? acc + e.deltaY : 0;
    if (acc >= WHEEL_OPEN_DISTANCE) {
      acc = 0;
      openGallery();
    }
  }, { passive: true });
}

export function setupGallery() {
  $('orbit-open').addEventListener('click', openGallery);
  $('orbit-close').addEventListener('click', closeGallery);
  setupPointer();
  setupKeys();
  setupSearchBox();
  setupWheelOpen();
  addEventListener('resize', () => { if (state.open) resize(); });
  onBookmarksChanged(() => { if (state.open && !state.closing) load(); });
}
