// 스티커 (prd.md F15): 오른쪽 아래 스티커 버튼 → 창에서 스티커를 누르거나 끌어 붙이고, 붙인 스티커는 끌어 옮긴다
// 다른 카드와 달리 압핀 없이도 마지막 자리가 늘 저장되고 새 탭마다 그 자리에 보인다.
// 마우스를 올리면 오른쪽 위 작은 X — 누르면 확인 없이 바로 지운다.
import { el, svgEl } from '../lib/dom.js';
import { KEYS, getValue, setValue } from '../lib/storage.js';

const KINDS = [1, 2, 3, 4];
const STICKER_WIDTH = 150; // 붙인 스티커 한 장 너비 (CSS .sticker와 같게)
const DRAG_START = 4;      // 이만큼 움직여야 끌기로 본다 (클릭과 구분)
const KEY_STEP = 10;       // 방향키로 옮기는 거리 (Shift면 4배)
const stickerSrc = (kind) => `../images/stickers/sticker-${kind}.png`;

/** 저장값 정리: 모양이 맞는 것만 */
function sanitize(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((s) => s && typeof s.id === 'string' && KINDS.includes(s.kind)
    && Number.isFinite(s.left) && Number.isFinite(s.top));
}

const xIcon = () => svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '3', 'stroke-linecap': 'round', 'aria-hidden': 'true' },
  svgEl('path', { d: 'M7 7l10 10M17 7L7 17' }));

export async function setupStickers() {
  const layer = document.getElementById('sticker-layer');
  const btn = document.getElementById('sticker-open');
  const tray = document.getElementById('sticker-tray');
  const grid = document.getElementById('sticker-tray-grid');
  if (!layer || !btn || !tray || !grid) return;

  let stickers = [];
  let dragging = false;
  const save = () => setValue(KEYS.STICKERS, stickers);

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

  /** 맨 앞으로: 배열 · DOM 모두 맨 뒤로 보낸다 (저장 순서 = 겹치는 순서) */
  const toFront = (node, s) => {
    stickers = stickers.filter((x) => x !== s).concat(s);
    layer.append(node);
  };

  /** 붙인 스티커를 끌어 옮긴다. startX/Y는 잡은 점 — 트레이에서 끌어 온 새 스티커도 같은 함수로 */
  const drag = (node, s, e, grabX, grabY) => {
    dragging = true;
    node.classList.add('dragging');
    const move = (ev) => {
      const p = clamp(node, ev.clientX - grabX, ev.clientY - grabY);
      node.style.left = `${p.left}px`;
      node.style.top = `${p.top}px`;
    };
    const end = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      node.classList.remove('dragging');
      dragging = false;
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
    const node = el('div', { class: 'sticker', 'data-id': s.id, tabindex: '0', role: 'img', 'aria-label': '스티커 (방향키로 옮기기 · Delete로 지우기)' },
      el('img', { src: stickerSrc(s.kind), alt: '', draggable: 'false' }),
      el('button', { class: 'sticker-del', type: 'button', 'aria-label': '스티커 지우기', title: '지우기', onclick: (e) => { e.stopPropagation(); remove(s.id); } }, xIcon()));
    node.querySelector('img').addEventListener('load', () => place(node, s), { once: true });
    node.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.sticker-del')) return;
      e.preventDefault();
      node.focus({ preventScroll: true });
      toFront(node, s);
      drag(node, s, e, e.clientX - node.offsetLeft, e.clientY - node.offsetTop);
    });
    node.addEventListener('keydown', (e) => {
      if (e.target !== node) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(s.id); return; }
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
  };

  /** 새 스티커 하나를 붙인다 (자리는 왼쪽 위 기준) */
  const add = (kind, left, top) => {
    const s = { id: crypto.randomUUID(), kind, left: Math.round(left), top: Math.round(top) };
    stickers.push(s);
    const node = makeNode(s);
    layer.append(node);
    place(node, s);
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
