// 스티커 (prd.md F15): 오른쪽 아래 스티커 버튼 → 창에서 스티커를 누르거나 끌어 붙이고, 붙인 스티커는 끌어 옮긴다
// 다른 카드와 달리 압핀 없이도 마지막 자리가 늘 저장되고 새 탭마다 그 자리에 보인다.
// 마우스를 올리면 오른쪽 위 작은 X — 누르면 확인 없이 바로 지운다. 끌어서 스티커 버튼 위에 놓아도 지운다.
// 스티커 버튼 왼쪽 "스티커 모두 삭제" 버튼은 붙인 스티커를 한 번에 지운다 (되돌리기 없음).
// 나머지 세 모서리를 잡고 끌면 비율을 유지한 채 크기가 바뀐다 (맞은편 모서리는 제자리).
// 네 모서리 바로 바깥을 잡고 끌면 가운데를 축으로 기울어진다 (Shift = 15°씩).
import { el, svgEl } from '../lib/dom.js';
import { KEYS, getValue, setValue } from '../lib/storage.js';

const KINDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const STICKER_WIDTH = 150; // 붙인 스티커 한 장 처음 너비 (CSS .sticker와 같게)
const MIN_WIDTH = 60;      // 크기 조절 한계 — 너무 작으면 X · 모서리를 잡기 어렵다
const MAX_WIDTH = 480;
const SIZE_STEP = 10;      // + / − 키로 바꾸는 너비
// 크기 조절 모서리 (오른쪽 위는 지우기 X 자리라 뺀다). x · y = 끄는 방향 부호
const CORNERS = { tl: [-1, -1], bl: [-1, 1], br: [1, 1] };
const DRAG_START = 4;      // 이만큼 움직여야 끌기로 본다 (클릭과 구분)
const TRASH_SLOP = 8;      // 스티커 버튼 둘레 이만큼까지 "버튼 위"로 본다 (끌어다 놓아 지우기)
const KEY_STEP = 10;       // 방향키로 옮기는 거리 (Shift면 4배)
const ROT_SNAP = 15;       // Shift를 누르고 돌리면 이 각도씩
const ROT_ZERO = 4;        // 0°에서 이만큼 안이면 똑바로 (다시 바로 세우기 쉽게)
const ROT_KEY_STEP = 5;    // [ ] 키로 돌리는 각도
const ROT_CORNERS = ['tl', 'tr', 'bl', 'br'];
const stickerSrc = (kind) => `../images/stickers/sticker-${kind}.png`;

/** 저장값 정리: 모양이 맞는 것만 */
function sanitize(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((s) => s && typeof s.id === 'string' && KINDS.includes(s.kind)
    && Number.isFinite(s.left) && Number.isFinite(s.top))
    .map((s) => ({
      ...s,
      ...(Number.isFinite(s.width) ? { width: clampWidth(s.width) } : {}),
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

const clampWidth = (w) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w)));
/** 높이 ÷ 너비 — 그림을 아직 못 불러왔으면 정사각형으로 본다 */
const aspectOf = (node) => {
  const img = node.querySelector('img');
  return img?.naturalWidth ? img.naturalHeight / img.naturalWidth : 1;
};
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
  const syncClear = () => clearBtn?.setAttribute('aria-disabled', String(stickers.length === 0));
  const save = () => {
    syncClear();
    return setValue(KEYS.STICKERS, stickers);
  };

  /** 화면 밖으로 나가지 않게 (창 크기가 바뀌어도 보이게 — 저장값은 그대로) */
  const clamp = (node, left, top) => {
    const w = node.offsetWidth || STICKER_WIDTH;
    const h = node.offsetHeight || STICKER_WIDTH;
    return {
      left: Math.round(Math.min(Math.max(0, left), Math.max(0, innerWidth - w))),
      top: Math.round(Math.min(Math.max(0, top), Math.max(0, innerHeight - h))),
    };
  };
  const place = (node, s) => {
    const p = clamp(node, s.left, s.top);
    node.style.left = `${p.left}px`;
    node.style.top = `${p.top}px`;
  };

  const remove = (id) => {
    stickers = stickers.filter((s) => s.id !== id);
    layer.querySelector(`[data-id="${CSS.escape(id)}"]`)?.remove();
    save();
  };

  /** 겹치는 순서 = 배열 순서. DOM을 옮기면(append) 등장 효과가 다시 돌고 호버가 풀려 깜빡이므로 z-index로만 */
  const restack = () => stickers.forEach((x, i) => {
    const node = layer.querySelector(`[data-id="${CSS.escape(x.id)}"]`);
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
    const cx = node.offsetLeft + node.offsetWidth / 2;
    const cy = node.offsetTop + node.offsetHeight / 2;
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
    const cx0 = node.offsetLeft + w0 / 2;
    const cy0 = node.offsetTop + h0 / 2;
    // 고정되는 맞은편 모서리 (화면 좌표 — 기울어져 있으면 돌린 자리)
    const [ox, oy] = turn((-sx * w0) / 2, (-sy * h0) / 2, deg);
    const ax = cx0 + ox;
    const ay = cy0 + oy;
    // 기울지 않았으면 화면 밖으로 커지지 않게: 고정점에서 그 방향 화면 끝까지
    const maxW = deg ? MAX_WIDTH : Math.max(MIN_WIDTH, Math.min(MAX_WIDTH,
      sx < 0 ? ax : innerWidth - ax, (sy < 0 ? ay : innerHeight - ay) / ratio));
    dragging = true;
    node.classList.add('resizing');
    const move = (ev) => {
      // 스티커 좌표계로 돌려서, 가로 · 세로 중 더 많이 끈 쪽을 따른다 (세로는 비율로 너비로 바꿔 비교)
      const [dx, dy] = turn(ev.clientX - ax, ev.clientY - ay, -deg);
      const w = Math.min(maxW, clampWidth(Math.max(dx * sx, (dy * sy) / ratio)));
      const h = w * ratio;
      const [mx, my] = turn((sx * w) / 2, (sy * h) / 2, deg); // 고정점 → 새 가운데
      node.style.width = `${w}px`;
      node.style.left = `${Math.round(ax + mx - w / 2)}px`;
      node.style.top = `${Math.round(ay + my - h / 2)}px`;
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

  /** 커서가 스티커 버튼 위(둘레 TRASH_SLOP 포함)인지 — 끌어다 놓으면 지우는 자리 */
  const overButton = (ev) => {
    if (!btn.offsetParent) return false; // 버튼이 숨겨져 있으면(첫 화면 · 즐겨찾기 화면) 지우지 않음
    const r = btn.getBoundingClientRect();
    return ev.clientX >= r.left - TRASH_SLOP && ev.clientX <= r.right + TRASH_SLOP
      && ev.clientY >= r.top - TRASH_SLOP && ev.clientY <= r.bottom + TRASH_SLOP;
  };

  /** 붙인 스티커를 끌어 옮긴다. startX/Y는 잡은 점 — 트레이에서 끌어 온 새 스티커도 같은 함수로
   *  스티커 버튼 위에서 놓으면 그 스티커를 지운다 (사용자 결정, 2026-12-10) */
  const drag = (node, s, e, grabX, grabY) => {
    dragging = true;
    let hot = false;
    node.classList.add('dragging');
    btn.classList.add('trash-ready'); // 끄는 동안 스티커 버튼에 "여기에 놓으면 삭제" 안내
    const setHot = (v) => {
      if (hot === v) return;
      hot = v;
      btn.classList.toggle('trash-hot', v);
      node.classList.toggle('to-trash', v);
    };
    const move = (ev) => {
      const p = clamp(node, ev.clientX - grabX, ev.clientY - grabY);
      node.style.left = `${p.left}px`;
      node.style.top = `${p.top}px`;
      setHot(overButton(ev));
    };
    const end = (ev) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      node.classList.remove('dragging');
      dragging = false;
      const drop = hot && ev.type === 'pointerup';
      setHot(false);
      btn.classList.remove('trash-ready');
      if (drop) { remove(s.id); return; }
      s.left = node.offsetLeft;
      s.top = node.offsetTop;
      save();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    move(e);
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
    node.querySelector('img').addEventListener('load', () => place(node, s), { once: true });
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.sticker-del')) return;
      e.preventDefault();
      node.focus({ preventScroll: true });
      toFront(s);
      const corner = e.target.closest('.sticker-size')?.dataset.corner;
      if (corner) resize(node, s, corner, e);
      else if (e.target.closest('.sticker-rot')) rotate(node, s, e);
      else drag(node, s, e, e.clientX - node.offsetLeft, e.clientY - node.offsetTop);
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
        s.width = clampWidth(w0 + grow * SIZE_STEP);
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

  const render = () => {
    layer.replaceChildren(...stickers.map(makeNode));
    [...layer.children].forEach((node, i) => place(node, stickers[i]));
    restack();
    syncClear();
  };

  // 스티커 모두 삭제 — 확인 · 되돌리기 없이 바로 (사용자 결정, 2026-12-10)
  clearBtn?.addEventListener('click', () => {
    if (!stickers.length) return;
    stickers = [];
    layer.replaceChildren();
    save();
  });

  /** 새 스티커 하나를 붙인다 (자리는 왼쪽 위 기준) */
  const add = (kind, left, top) => {
    const s = { id: crypto.randomUUID(), kind, left: Math.round(left), top: Math.round(top) };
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
      const { node } = add(kind, innerWidth / 2 - STICKER_WIDTH / 2 + offset, innerHeight / 2 - 100 + offset);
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
        const { s, node } = add(kind, ev.clientX - STICKER_WIDTH / 2, ev.clientY - STICKER_WIDTH / 2);
        drag(node, s, ev, STICKER_WIDTH / 2, STICKER_WIDTH / 2);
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
  addEventListener('resize', () => [...layer.children].forEach((node) => {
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
