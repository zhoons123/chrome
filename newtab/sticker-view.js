// 스티커 (prd.md F15): 오른쪽 아래 스티커 버튼 → 창에서 스티커를 누르거나 끌어 붙이고, 붙인 스티커는 끌어 옮긴다
// 다른 카드와 달리 압핀 없이도 마지막 자리가 늘 저장되고 새 탭마다 그 자리에 보인다.
// 마우스를 올리면 오른쪽 위 작은 X — 누르면 확인 없이 바로 지운다. 끌어서 화면 아래 X 버튼(위젯을 끌 때와 같은 것, drag.js)에 놓아도 지운다 (사용자 결정, 2026-12-12).
// 스티커 버튼 왼쪽 "스티커 모두 삭제" 버튼은 붙인 스티커를 한 번에 지운다 (되돌리기 없음).
// 나머지 세 모서리를 잡고 끌면 비율을 유지한 채 크기가 바뀐다 (맞은편 모서리는 제자리).
// 네 모서리 바로 바깥을 잡고 끌면 가운데를 축으로 기울어진다 (Shift = 15°씩).
// 열린 메모의 내용 칸 위에 놓으면 그 메모 안으로 쏙 들어가 작아지고, 내용 칸 밖으로 끌어내면 툭 튀어나와 원래 크기로 (사용자 결정, 2026-12-11).
// 메모 안 스티커는 s.memo = 메모 id, left · top은 그 메모 스티커 자리(.memo-sticker-box) 기준.
import { el, svgEl } from '../lib/dom.js';
import { KEYS, getValue, setValue } from '../lib/storage.js';
import { showDropZone, trackDropZone, hideDropZone, dropGone } from './drag.js';

const KINDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
/** 누르는 동안 바뀌는 그림(sticker-n-press.webp)이 있는 스티커 (사용자 결정, 2026-12-12) */
const PRESS_KINDS = new Set([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
const PRESS_MIN_MS = 600;  // 짧게 눌러도 바뀐 표정이 보이게 적어도 이만큼은 보여 준다
const STICKER_WIDTH = 150; // 그림 비율을 아직 모를 때만 쓰는 너비 (CSS .sticker와 같게)
const DEFAULT_SIDE = 180;  // 처음 붙인 크기 = 긴 변 — 그림 비율이 달라도 모든 스티커가 같은 크기로 보이게 (사용자 결정, 2026-12-12)
const MIN_WIDTH = 60;      // 크기 조절 한계 — 너무 작으면 X · 모서리를 잡기 어렵다
const MAX_WIDTH = 480;
const MAX_SIDE = 480; // 가장 크게 키웠을 때 긴 변 — 그림 비율이 달라도 모든 스티커의 최대 크기를 같게 (사용자 결정, 2026-12-11)
const SIZE_STEP = 10;      // + / − 키로 바꾸는 너비
// 크기 조절 모서리 (오른쪽 위는 지우기 X 자리라 뺀다). x · y = 끄는 방향 부호
const CORNERS = { tl: [-1, -1], bl: [-1, 1], br: [1, 1] };
const DRAG_START = 4;      // 이만큼 움직여야 끌기로 본다 (클릭과 구분)
const KEY_STEP = 10;       // 방향키로 옮기는 거리 (Shift면 4배)
const ROT_SNAP = 15;       // Shift를 누르고 돌리면 이 각도씩
const ROT_ZERO = 4;        // 0°에서 이만큼 안이면 똑바로 (다시 바로 세우기 쉽게)
const ROT_KEY_STEP = 5;    // [ ] 키로 돌리는 각도
const ROT_CORNERS = ['tl', 'tr', 'bl', 'br'];
const MIN_IN_MEMO = 28;    // 메모 안에서는 더 작게까지 (메모가 작아서)
const FIT_RATIO = 0.4;     // 메모에 들어갈 때 내용 칸 너비의 이만큼까지 줄인다
const GULP_MS = 460;       // 쏙 들어가는 효과
const POP_MS = 380;        // 툭 튀어나오는 효과
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const boxOf = (memoId) => document.querySelector(`.memo-sticker-box[data-memo-id="${CSS.escape(memoId)}"]`);
const nodeOf = (id) => document.querySelector(`.sticker[data-id="${CSS.escape(id)}"]`);
const isMemoBox = (host) => Boolean(host?.classList?.contains('memo-sticker-box'));
/** 스티커가 놓인 칸의 크기 — 화면 층이면 창 크기, 메모 안이면 그 내용 칸 */
const hostSize = (host) => (isMemoBox(host) ? [host.clientWidth, host.clientHeight] : [innerWidth, innerHeight]);
/** 그 칸의 왼쪽 위가 화면에서 어디인지 (화면 층은 0, 0) */
const originOf = (host) => (isMemoBox(host) ? host.getBoundingClientRect() : { left: 0, top: 0 });
/** 크기 조절 한계 — 메모 안이면 28px ~ 내용 칸 너비 */
const limitsOf = (node) => {
  const host = node.parentElement;
  return isMemoBox(host) ? [MIN_IN_MEMO, Math.max(MIN_IN_MEMO, host.clientWidth)] : [MIN_WIDTH, maxWidthOf(node)];
};
/** 화면 스티커의 최대 너비 — 긴 변이 MAX_SIDE가 되는 너비 (세로로 긴 그림은 높이가 480에서 멈춤) */
const maxWidthOf = (node) => Math.max(MIN_WIDTH, Math.round(MAX_SIDE / Math.max(1, aspectOf(node))));
const inside = (box, ev) => {
  const r = box.getBoundingClientRect();
  return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
};
/** 커서 밑의 열린 메모 내용 칸 — 여러 장이 겹치면 맨 앞 메모 */
const boxUnder = (ev) => [...document.querySelectorAll('.memo.open:not(.minimized) .memo-sticker-box')]
  .filter((box) => box.offsetParent && !box.closest('[inert]') && inside(box, ev))
  .sort((a, b) => Number(b.closest('.memo').style.zIndex || 0) - Number(a.closest('.memo').style.zIndex || 0))[0] || null;
let dragLayer = null;
/** 끄는 동안 스티커를 메모 · 패널 위로 올려 두는 층 (메모 카드는 overflow: hidden이라 밖으로 꺼내려면 따로 있어야) */
const ensureDragLayer = () => {
  if (!dragLayer) dragLayer = document.body.appendChild(el('div', { class: 'sticker-drag-layer' }));
  return dragLayer;
};
const stickerSrc = (kind) => `../images/stickers/sticker-${kind}.png`;

/** 저장값 정리: 모양이 맞는 것만 */
function sanitize(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((s) => s && typeof s.id === 'string' && KINDS.includes(s.kind)
    && Number.isFinite(s.left) && Number.isFinite(s.top))
    .map((s) => ({
      ...s,
      ...(Number.isFinite(s.width) ? { width: s.memo ? Math.round(Math.max(MIN_IN_MEMO, Math.min(MAX_WIDTH, s.width))) : clampWidth(s.width) } : {}),
      ...(Number.isFinite(s.rot) ? { rot: normalizeDeg(s.rot) } : {}),
    }));
}

/** 각도를 -180 ~ 180으로 */
const normalizeDeg = (d) => {
  const n = ((d % 360) + 540) % 360 - 180;
  return Math.round(n * 10) / 10;
};
const setRot = (node, s) => node.style.setProperty('--rot', `${s.rot || 0}deg`);
const RAD = Math.PI / 180;
/** (x, y)를 각도만큼 돌린 값 */
const turn = (x, y, deg) => {
  const c = Math.cos(deg * RAD);
  const n = Math.sin(deg * RAD);
  return [x * c - y * n, x * n + y * c];
};

const clampWidth = (w, min = MIN_WIDTH, max = MAX_WIDTH) => Math.round(Math.min(max, Math.max(min, w)));
/** 높이 ÷ 너비 — 그림을 아직 못 불러왔으면 정사각형으로 본다 */
const aspectOf = (node) => {
  const img = node.querySelector('img');
  return img?.naturalWidth ? img.naturalHeight / img.naturalWidth : 1;
};
/** 처음 붙일 때의 너비: 긴 변이 DEFAULT_SIDE가 되게 (비율은 그림을 불러온 뒤에만 맞다) */
const defaultWidthOf = (node) => Math.round(DEFAULT_SIDE / Math.max(1, aspectOf(node)));
const setWidth = (node, s) => { node.style.width = `${s.width ?? STICKER_WIDTH}px`; };

const xIcon = () => svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '3', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
  svgEl('path', { d: 'M7 7l10 10M17 7L7 17' }));

export async function setupStickers() {
  const layer = document.getElementById('sticker-layer');
  const btn = document.getElementById('sticker-open');
  const tray = document.getElementById('sticker-tray');
  const grid = document.getElementById('sticker-tray-grid');
  const clearBtn = document.getElementById('sticker-clear');
  if (!layer || !btn || !tray || !grid) return;

  let stickers = [];
  let dragging = false;
  /** 붙인 스티커가 없으면 "모두 삭제"를 흐리게 (눌러도 할 일이 없다는 표시 — 모두 닫기와 같은 모양) */
  // 메모 안 스티커는 메모의 내용이라 "모두 삭제"에 세지 않는다
  const syncClear = () => clearBtn?.setAttribute('aria-disabled', String(!stickers.some((s) => !s.memo)));
  const save = () => {
    syncClear();
    return setValue(KEYS.STICKERS, stickers);
  };

  /** 화면 밖으로 나가지 않게 (창 크기가 바뀌어도 보이게 — 저장값은 그대로) */
  const clamp = (node, left, top) => {
    const w = node.offsetWidth || STICKER_WIDTH;
    const h = node.offsetHeight || STICKER_WIDTH;
    const [hw, hh] = hostSize(node.parentElement);
    return {
      left: Math.round(Math.min(Math.max(0, left), Math.max(0, hw - w))),
      top: Math.round(Math.min(Math.max(0, top), Math.max(0, hh - h))),
    };
  };
  const place = (node, s) => {
    const p = clamp(node, s.left, s.top);
    node.style.left = `${p.left}px`;
    node.style.top = `${p.top}px`;
  };

  const remove = (id) => {
    stickers = stickers.filter((s) => s.id !== id);
    nodeOf(id)?.remove();
    save();
  };

  /** 겹치는 순서 = 배열 순서. DOM을 옮기면(append) 등장 효과가 다시 돌고 호버가 풀려 깜빡이므로 z-index로만 */
  const restack = () => stickers.forEach((x, i) => {
    const node = nodeOf(x.id);
    if (node) node.style.zIndex = String(i + 1);
  });
  /** 맨 앞으로: 배열 맨 뒤로 보낸다 (저장 순서 = 겹치는 순서) */
  const toFront = (s) => {
    if (stickers.at(-1) === s) return;
    stickers = stickers.filter((x) => x !== s).concat(s);
    restack();
  };

  /** 모서리 바깥을 끌어 기울이기 — 스티커 가운데를 축으로, 잡은 점이 돈 만큼 */
  const rotate = (node, s, e) => {
    const o = originOf(node.parentElement);
    const cx = o.left + node.offsetLeft + node.offsetWidth / 2;
    const cy = o.top + node.offsetTop + node.offsetHeight / 2;
    const angleAt = (ev) => Math.atan2(ev.clientY - cy, ev.clientX - cx) / RAD;
    const start = angleAt(e);
    const rot0 = s.rot || 0;
    dragging = true;
    node.classList.add('rotating');
    const move = (ev) => {
      let deg = normalizeDeg(rot0 + angleAt(ev) - start);
      if (ev.shiftKey) deg = normalizeDeg(Math.round(deg / ROT_SNAP) * ROT_SNAP);
      else if (Math.abs(deg) < ROT_ZERO) deg = 0;
      s.rot = deg;
      setRot(node, s);
    };
    const end = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      node.classList.remove('rotating');
      dragging = false;
      if (!s.rot) delete s.rot;
      save();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  };

  /** 모서리를 끌어 크기 조절 — 맞은편 모서리를 고정하고, 비율은 그림 그대로 */
  const resize = (node, s, corner, e) => {
    const [sx, sy] = CORNERS[corner];
    const ratio = aspectOf(node);
    const deg = s.rot || 0;
    const w0 = node.offsetWidth;
    const h0 = node.offsetHeight;
    const host = node.parentElement;
    const o = originOf(host); // 메모 안이면 그 내용 칸 기준 → 화면 좌표로 바꿔 계산
    const [hw, hh] = hostSize(host);
    const [minW, maxBase] = limitsOf(node);
    const cx0 = o.left + node.offsetLeft + w0 / 2;
    const cy0 = o.top + node.offsetTop + h0 / 2;
    // 고정되는 맞은편 모서리 (화면 좌표 — 기울어져 있으면 돌린 자리)
    const [ox, oy] = turn((-sx * w0) / 2, (-sy * h0) / 2, deg);
    const ax = cx0 + ox;
    const ay = cy0 + oy;
    // 기울지 않았으면 칸(화면 · 메모 내용 칸) 밖으로 커지지 않게: 고정점에서 그 방향 끝까지
    const maxW = deg ? maxBase : Math.max(minW, Math.min(maxBase,
      sx < 0 ? ax - o.left : o.left + hw - ax, (sy < 0 ? ay - o.top : o.top + hh - ay) / ratio));
    dragging = true;
    node.classList.add('resizing');
    const move = (ev) => {
      // 스티커 좌표계로 돌려서, 가로 · 세로 중 더 많이 끈 쪽을 따른다 (세로는 비율로 너비로 바꿔 비교)
      const [dx, dy] = turn(ev.clientX - ax, ev.clientY - ay, -deg);
      const w = Math.min(maxW, clampWidth(Math.max(dx * sx, (dy * sy) / ratio), minW, maxBase));
      const h = w * ratio;
      const [mx, my] = turn((sx * w) / 2, (sy * h) / 2, deg); // 고정점 → 새 가운데
      node.style.width = `${w}px`;
      node.style.left = `${Math.round(ax + mx - w / 2 - o.left)}px`;
      node.style.top = `${Math.round(ay + my - h / 2 - o.top)}px`;
    };
    const end = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      node.classList.remove('resizing');
      dragging = false;
      s.width = node.offsetWidth;
      s.left = node.offsetLeft;
      s.top = node.offsetTop;
      save();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    move(e);
  };

  /** 메모에서 꺼낸 스티커가 내용 칸 밖으로 나가는 순간: 들어가기 전 크기로 툭 튀어나온다. 잡은 점은 커서 밑에 그대로 */
  const popOut = (node, s, grab) => {
    const oldW = node.offsetWidth;
    const newW = s.outWidth || defaultWidthOf(node);
    delete s.outWidth;
    node.style.width = `${newW}px`;
    const k = newW / oldW;
    grab.x *= k;
    grab.y *= k;
    if (reducedMotion()) return;
    node.animate([
      { scale: String(oldW / newW) },
      { scale: '1.16', offset: 0.55 },
      { scale: '0.96', offset: 0.8 },
      { scale: '1' },
    ], { duration: POP_MS, easing: 'ease-out' });
  };

  /** 메모 내용 칸에 들어갈 때의 너비 — 내용 칸 너비의 FIT_RATIO까지 (원래 더 작으면 그대로) */
  const fitWidth = (node, box) => {
    const fit = Math.max(MIN_IN_MEMO, Math.round(Math.min(box.clientWidth * FIT_RATIO, (box.clientHeight * 0.7) / aspectOf(node))));
    return Math.min(node.offsetWidth, fit);
  };

  /** 메모 내용 칸에 넣는다. same = 같은 메모 안에서 옮긴 것(크기 그대로, 효과 없음)
   *  preview = 끄는 동안 미리 작아져 있던 모양 { k, tx, ty } — 쏙 효과가 그 모양에서 이어지게 */
  const dropInto = (node, s, box, ev, grab, same, preview = null) => {
    const r = box.getBoundingClientRect();
    const curW = node.offsetWidth;
    const ratio = aspectOf(node);
    let w = Math.min(curW, box.clientWidth);
    if (!same) {
      // 메모 크기에 맞게 작아진다 — 꺼낼 때 돌아갈 크기는 기억해 둔다
      s.outWidth = curW;
      w = fitWidth(node, box);
    }
    w = Math.max(MIN_IN_MEMO, Math.round(w));
    const k = w / curW;
    const h = w * ratio;
    const left = Math.round(Math.min(Math.max(0, ev.clientX - r.left - grab.x * k), Math.max(0, box.clientWidth - w)));
    const top = Math.round(Math.min(Math.max(0, ev.clientY - r.top - grab.y * k), Math.max(0, box.clientHeight - h)));
    const finish = () => {
      box.append(node);
      node.style.width = `${w}px`;
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
      s.memo = box.dataset.memoId;
      s.width = w;
      s.left = left;
      s.top = top;
      dragging = false;
      restack();
      save();
    };
    if (same || reducedMotion()) { finish(); return; }
    // 쏙: 화면 층에서 내용 칸의 자리로 날아가며 작아졌다가 살짝 튕기고, 그 뒤 메모 안으로 옮긴다
    const from = { left: node.style.left, top: node.style.top, width: `${curW}px` };
    const to = { left: `${r.left + left}px`, top: `${r.top + top}px`, width: `${w}px` };
    Object.assign(node.style, to);
    box.classList.remove('sticker-gulp');
    void box.offsetWidth; // 같은 메모에 이어서 넣어도 출렁임이 다시 돌게
    box.classList.add('sticker-gulp');
    box.addEventListener('animationend', () => box.classList.remove('sticker-gulp'), { once: true });
    dragging = true;
    // 끄는 동안 이미 작아져 있었으면 그 모양에서 시작한다 (크기가 튀지 않게)
    const start = preview ? { scale: String(preview.k), translate: `${preview.tx}px ${preview.ty}px` } : { scale: '1', translate: '0px 0px' };
    node.animate([
      { ...from, ...start, opacity: preview ? 0.9 : 1 },
      { ...to, scale: '0.72', translate: '0px 0px', opacity: 0.85, offset: 0.6 },
      { ...to, scale: '1.1', translate: '0px 0px', opacity: 1, offset: 0.82 },
      { ...to, scale: '1', translate: '0px 0px', opacity: 1 },
    ], { duration: GULP_MS, easing: 'ease-in-out' }).finished.then(finish, finish);
  };

  /** 붙인 스티커를 끌어 옮긴다. grabX/Y는 잡은 점(스티커 왼쪽 위 기준) — 트레이에서 끌어 온 새 스티커도 같은 함수로
   *  화면 아래 X 버튼에 놓으면 지우고(사용자 결정, 2026-12-12), 열린 메모의 내용 칸 위에서 놓으면 그 메모 안으로 (2026-12-11) */
  const drag = (node, s, e, grabX, grabY) => {
    dragging = true;
    let hot = false;
    let target = null;
    const grab = { x: grabX, y: grabY };
    // 메모 안에 있던 스티커면 그 내용 칸 — 밖으로 나가는 순간 툭 튀어나온다
    const fromBox = isMemoBox(node.parentElement) ? node.parentElement : null;
    let popped = !fromBox;
    // 끄는 동안은 메모 · 패널 위 층으로 (같은 화면 자리 그대로)
    const o = originOf(node.parentElement);
    const startLeft = o.left + node.offsetLeft;
    const startTop = o.top + node.offsetTop;
    ensureDragLayer().append(node);
    node.style.left = `${startLeft}px`;
    node.style.top = `${startTop}px`;
    node.classList.add('dragging');
    showDropZone('여기에 놓으면 삭제');
    const setTarget = (box) => {
      if (target === box) return;
      target?.classList.remove('sticker-target');
      target = box;
      target?.classList.add('sticker-target');
    };
    // 끄는 중 미리 보기: 다른 메모의 내용 칸 위면 메모에 맞는 크기까지 커서 쪽으로 작아지며 흔들린다 (사용자 결정, 2026-12-11)
    // 커서 자리가 그대로 남도록 가운데 기준 scale에 (1 - k) × (잡은 점 − 가운데)만큼 translate를 더한다
    let preview = null;
    const setPreview = (box) => {
      const want = box && !reducedMotion() && (popped || box !== fromBox);
      if (!want) {
        if (!preview) return;
        preview = null;
        node.classList.remove('to-memo');
        node.style.scale = '';
        node.style.translate = '';
        return;
      }
      const k = Math.min(1, fitWidth(node, box) / node.offsetWidth);
      const tx = Math.round((1 - k) * (grab.x - node.offsetWidth / 2));
      const ty = Math.round((1 - k) * (grab.y - node.offsetHeight / 2));
      if (preview && preview.k === k && preview.tx === tx && preview.ty === ty) return;
      preview = { k, tx, ty };
      node.classList.add('to-memo');
      node.style.scale = String(k);
      node.style.translate = `${tx}px ${ty}px`;
    };
    const move = (ev) => {
      if (!popped && !inside(fromBox, ev)) {
        popped = true;
        popOut(node, s, grab);
      }
      const p = clamp(node, ev.clientX - grab.x, ev.clientY - grab.y);
      node.style.left = `${p.left}px`;
      node.style.top = `${p.top}px`;
      hot = trackDropZone(node, ev.clientX, ev.clientY);
      setTarget(hot ? null : boxUnder(ev));
      setPreview(target);
    };
    const end = (ev) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      node.classList.remove('dragging');
      dragging = false;
      const drop = hot && ev.type === 'pointerup';
      const box = target;
      const shrunk = ev.type === 'pointerup' && box ? preview : null;
      setPreview(null); // 미리 보기 모양을 지운다 — 메모에 넣을 때는 쏙 효과가 같은 모양(shrunk)에서 이어 받는다
      setTarget(null);
      hideDropZone();
      if (drop) { dropGone(node, () => remove(s.id)); return; } // X 버튼 속으로 사라진 뒤 지운다
      node.classList.remove('drop-near');
      if (box && ev.type === 'pointerup') { dropInto(node, s, box, ev, grab, !popped && box === fromBox, shrunk); return; }
      if (fromBox && !popped && fromBox.isConnected) { dropInto(node, s, fromBox, ev, grab, true); return; } // 취소되면 제자리로
      // 화면에 붙인다 (화면 층은 창 왼쪽 위 기준이라 자리 그대로)
      delete s.memo;
      delete s.outWidth;
      layer.append(node);
      s.left = node.offsetLeft;
      s.top = node.offsetTop;
      s.width = node.offsetWidth;
      restack();
      save();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    move(e);
  };

  /** 누르는 그림을 미리 넣어 둔다 — 마우스를 올렸을 때 불러와 새 탭을 여는 속도는 그대로 */
  const loadPress = (node, kind) => {
    if (!PRESS_KINDS.has(kind) || node.querySelector('.sticker-press')) return;
    node.querySelector('img').after(el('img', { class: 'sticker-press', src: `../images/stickers/sticker-${kind}-press.webp`, alt: '', draggable: 'false' }));
  };
  /** 누르는 동안(끄는 동안 포함) 표정이 바뀐 그림으로. 그림을 다 불러온 뒤에만 바꿔 빈 화면이 깜빡이지 않게 */
  const press = async (node, kind) => {
    loadPress(node, kind);
    const img = node.querySelector('.sticker-press');
    if (!img) return;
    const token = {};
    node.pressToken = token; // 이어서 또 누르면 앞의 타이머가 그림을 되돌리지 않게
    const since = performance.now();
    const released = new Promise((done) => {
      ['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, done, { once: true }));
    });
    try { await img.decode(); } catch { return; }
    if (node.pressToken !== token) return;
    node.classList.add('pressed');
    await released;
    await new Promise((done) => { setTimeout(done, Math.max(0, PRESS_MIN_MS - (performance.now() - since))); });
    if (node.pressToken === token) node.classList.remove('pressed');
  };

  const makeNode = (s) => {
    const node = el('div', { class: 'sticker', 'data-id': s.id, tabindex: '0', role: 'img', 'aria-label': '스티커 (방향키로 옮기기 · + − 로 크기 · [ ] 로 기울이기 · Delete로 지우기)' },
      el('img', { src: stickerSrc(s.kind), alt: '', draggable: 'false' }),
      el('button', { class: 'sticker-del', type: 'button', 'aria-label': '스티커 지우기', title: '지우기', onclick: (e) => { e.stopPropagation(); remove(s.id); } }, xIcon()),
      ...Object.keys(CORNERS).map((c) => el('span', { class: `sticker-size sticker-size-${c}`, 'data-corner': c, 'aria-hidden': 'true' })),
      ...ROT_CORNERS.map((c) => el('span', { class: `sticker-rot sticker-rot-${c}`, 'aria-hidden': 'true', title: '끌어서 기울이기 · 두 번 누르면 똑바로' })));
    setWidth(node, s);
    setRot(node, s);
    // 처음 붙일 때 효과는 한 번만 — 클래스가 남아 있으면 다시 그릴 때 또 돈다
    node.addEventListener('animationend', () => node.classList.remove('just-added'));
    node.querySelector('img').addEventListener('load', () => {
      // 크기를 바꾼 적 없는 예전 스티커(너비 저장 없음)도 같은 기본 크기로 — 한 번 정해 저장해 두면 다음 새 탭에서 출렁이지 않는다
      if (!s.memo && !s.width) { s.width = defaultWidthOf(node); setWidth(node, s); save(); }
      // 예전에 더 크게 키워 둔 스티커는 그림 비율을 안 뒤 새 최대 크기로 줄여 그린다
      if (!s.memo && s.width > maxWidthOf(node)) { s.width = maxWidthOf(node); setWidth(node, s); }
      place(node, s);
    }, { once: true });
    node.addEventListener('pointerenter', () => loadPress(node, s.kind), { once: true });
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.sticker-del')) return;
      e.preventDefault();
      // 메모 안 스티커를 잡아도 메모 카드가 끌리지 않게 (카드 가장자리로 끌기 · 맨 앞으로는 메모 쪽 일)
      if (isMemoBox(node.parentElement)) e.stopPropagation();
      node.focus({ preventScroll: true });
      toFront(s);
      const corner = e.target.closest('.sticker-size')?.dataset.corner;
      if (corner) resize(node, s, corner, e);
      else if (e.target.closest('.sticker-rot')) rotate(node, s, e);
      else {
        press(node, s.kind);
        const o = originOf(node.parentElement);
        drag(node, s, e, e.clientX - o.left - node.offsetLeft, e.clientY - o.top - node.offsetTop);
      }
    });
    // 기울이는 칸을 두 번 누르면 똑바로
    node.addEventListener('dblclick', (e) => {
      if (!e.target.closest('.sticker-rot') || !s.rot) return;
      delete s.rot;
      setRot(node, s);
      save();
    });
    node.addEventListener('keydown', (e) => {
      if (e.target !== node) return;
      // [ ] = 기울이기
      const tilt = { '[': -1, ']': 1 }[e.key];
      if (tilt) {
        e.preventDefault();
        s.rot = normalizeDeg((s.rot || 0) + tilt * ROT_KEY_STEP);
        if (!s.rot) delete s.rot;
        setRot(node, s);
        save();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(s.id); return; }
      // + / − = 크기 (가운데를 기준으로 커지고 작아짐)
      const grow = { '+': 1, '=': 1, '-': -1, '_': -1 }[e.key];
      if (grow) {
        e.preventDefault();
        const w0 = node.offsetWidth;
        const h0 = node.offsetHeight;
        s.width = clampWidth(w0 + grow * SIZE_STEP, ...limitsOf(node));
        setWidth(node, s);
        const p = clamp(node, node.offsetLeft - (s.width - w0) / 2, node.offsetTop - (node.offsetHeight - h0) / 2);
        s.left = p.left;
        s.top = p.top;
        place(node, s);
        save();
        return;
      }
      const step = e.shiftKey ? KEY_STEP * 4 : KEY_STEP;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (!d) return;
      e.preventDefault();
      const p = clamp(node, node.offsetLeft + d[0], node.offsetTop + d[1]);
      s.left = p.left;
      s.top = p.top;
      place(node, s);
      save();
    });
    return node;
  };

  /** 스티커 하나를 제자리(화면 층 · 메모 내용 칸)에 그린다 — 메모 카드가 아직 없으면 나중에(loa-memo-card) */
  const mount = (s) => {
    const host = s.memo ? boxOf(s.memo) : layer;
    if (!host) return;
    const node = makeNode(s);
    host.append(node);
    place(node, s);
  };
  const render = () => {
    document.querySelectorAll('.sticker').forEach((node) => node.remove());
    stickers.forEach(mount);
    restack();
    syncClear();
  };

  // 메모 내용 칸 크기가 바뀌면 안의 스티커를 칸 안으로만 다시 놓는다 (닫혀 있다 열릴 때도)
  const boxResize = new ResizeObserver((entries) => entries.forEach(({ target: box }) => {
    box.querySelectorAll('.sticker').forEach((node) => {
      const s = stickers.find((x) => x.id === node.dataset.id);
      if (s) place(node, s);
    });
  }));
  const mountMemo = (memoId) => {
    const box = boxOf(memoId);
    if (!box) return;
    boxResize.observe(box);
    stickers.filter((s) => s.memo === memoId && !nodeOf(s.id)).forEach(mount);
    restack();
  };
  document.addEventListener('loa-memo-card', (e) => mountMemo(e.detail.id));
  // 메모를 지우면 그 안의 스티커도 지운다
  document.addEventListener('loa-memo-removed', (e) => {
    const gone = stickers.filter((s) => s.memo === e.detail.id);
    if (!gone.length) return;
    stickers = stickers.filter((s) => s.memo !== e.detail.id);
    gone.forEach((s) => nodeOf(s.id)?.remove());
    save();
  });

  // 스티커 모두 삭제 — 확인 · 되돌리기 없이 바로 (사용자 결정, 2026-12-10)
  clearBtn?.addEventListener('click', () => {
    if (!stickers.some((s) => !s.memo)) return;
    stickers = stickers.filter((s) => s.memo); // 메모 안 스티커는 그대로
    layer.replaceChildren();
    save();
  });

  /** 새 스티커 하나를 붙인다 — (cx, cy)가 가운데. 크기는 창에 이미 떠 있는 그림(pick)의 비율로 바로 정한다 */
  const add = (kind, pick, cx, cy) => {
    const width = defaultWidthOf(pick);
    const height = width * aspectOf(pick);
    const s = { id: crypto.randomUUID(), kind, left: Math.round(cx - width / 2), top: Math.round(cy - height / 2), width };
    stickers.push(s);
    const node = makeNode(s);
    layer.append(node);
    place(node, s);
    restack();
    return { s, node };
  };

  // ── 스티커 창 ──
  const openTray = () => {
    tray.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  };
  const closeTray = () => {
    if (tray.hidden) return;
    tray.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', () => (tray.hidden ? openTray() : closeTray()));
  document.addEventListener('pointerdown', (e) => {
    if (!tray.hidden && !e.target.closest('.sticker-dock')) closeTray();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !tray.hidden) {
      e.stopPropagation();
      closeTray();
      btn.focus();
    }
  }, true);

  grid.replaceChildren(...KINDS.map((kind) => {
    const pick = el('button', { class: 'sticker-pick', type: 'button', 'aria-label': `스티커 ${kind} 붙이기` },
      el('img', { src: stickerSrc(kind), alt: '', draggable: 'false' }));
    // 누르면 화면 가운데쯤(여러 장이면 조금씩 비껴), 끌면 놓은 자리에
    pick.addEventListener('click', (e) => {
      if (pick.dataset.dragged) { delete pick.dataset.dragged; return; }
      const offset = (stickers.length % 6) * 24;
      const { node } = add(kind, pick, innerWidth / 2 + offset, innerHeight / 2 + offset);
      node.classList.add('just-added');
      save();
      if (e.detail === 0) node.focus();
    });
    pick.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX;
      const sy = e.clientY;
      const watch = (ev) => {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_START) return;
        stop();
        pick.dataset.dragged = '1';
        const { s, node } = add(kind, pick, ev.clientX, ev.clientY);
        press(node, kind);
        drag(node, s, ev, s.width / 2, (s.width * aspectOf(pick)) / 2);
      };
      const stop = () => {
        document.removeEventListener('pointermove', watch);
        document.removeEventListener('pointerup', stop);
      };
      document.addEventListener('pointermove', watch);
      document.addEventListener('pointerup', stop);
    });
    return pick;
  }));

  // 창 크기가 바뀌면 화면 안으로만 다시 놓는다 (저장한 자리는 그대로)
  addEventListener('resize', () => document.querySelectorAll('.sticker').forEach((node) => {
    const s = stickers.find((x) => x.id === node.dataset.id);
    if (s) place(node, s);
  }));

  // 다른 새 탭에서 붙이거나 옮긴 것도 반영 (내가 저장한 값이 돌아온 것이면 그대로)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEYS.STICKERS] || dragging) return;
    const next = sanitize(changes[KEYS.STICKERS].newValue);
    if (JSON.stringify(next) === JSON.stringify(stickers)) return;
    stickers = next;
    render();
  });

  try {
    stickers = sanitize(await getValue(KEYS.STICKERS, []));
  } catch {
    stickers = [];
  }
  render();
}
