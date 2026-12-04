// 오른쪽 위 위젯 버튼 → 패널 열기/닫기 + 아무 곳이나 끌어서 옮기기 + 압핀으로 위치 고정 (prd.md 4장)
//
// - 고정 안 한 패널: 한 번에 하나만 열린다. 같은 버튼 · 바깥 클릭 · Esc로 닫힘. 닫으면 다음엔 기본 위치에서 열림
// - 압핀으로 고정한 패널: 새 탭을 열 때마다 고정한 위치에 열려 있다.
//   다른 버튼 · 바깥 클릭 · Esc로 닫히지 않고, 자기 버튼을 다시 눌렀을 때만 닫힌다
// - 고정 위치는 chrome.storage.local에 { 패널 id: { left, top } }로 저장

import { KEYS, getValue, setValue } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);
const Z_BASE = 19; // 패널끼리의 앞뒤 순서는 19부터 (오른쪽 위 버튼 모음은 그보다 위)

export async function setupPanels() {
  const buttons = [...document.querySelectorAll('.dock-btn[data-panel]')];
  const ids = buttons.map((b) => b.dataset.panel);
  const buttonOf = (id) => buttons.find((b) => b.dataset.panel === id);

  const pins = await getValue(KEYS.PANEL_PINS, {});
  const open = new Set();
  let order = [...ids]; // 뒤에 있을수록 앞에 보인다

  const isPinned = (id) => Boolean(pins[id]);
  const savePins = () => setValue(KEYS.PANEL_PINS, pins);

  /** 누르거나 끈 패널을 맨 앞으로 */
  const bringToFront = (id) => {
    order = [...order.filter((x) => x !== id), id];
    order.forEach((x, i) => { $(x).style.zIndex = String(Z_BASE + i); });
  };

  /** 화면 밖으로 나가지 않게 위치를 맞춘다 */
  const place = (panel, left, top) => {
    const rect = panel.getBoundingClientRect();
    const x = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - rect.width));
    const y = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - rect.height));
    panel.style.left = `${Math.round(x)}px`;
    panel.style.top = `${Math.round(y)}px`;
    panel.style.right = 'auto';
    return { left: Math.round(x), top: Math.round(y) };
  };

  const resetPlace = (panel) => {
    panel.style.left = '';
    panel.style.top = '';
    panel.style.right = '';
  };

  const syncBody = () => {
    // 버튼 이름표는 고정 안 한 패널이 열려 있을 때만 숨긴다 (고정 패널은 늘 떠 있으므로)
    const floating = [...open].some((id) => !isPinned(id));
    document.body.classList.toggle('panel-open', floating);
  };

  const show = (id, { focus = true } = {}) => {
    const panel = $(id);
    if (isPinned(id)) place(panel, pins[id].left, pins[id].top);
    else resetPlace(panel); // 고정 안 한 패널은 항상 기본 위치에서
    panel.classList.add('open');
    panel.inert = false;
    buttonOf(id).setAttribute('aria-expanded', 'true');
    open.add(id);
    bringToFront(id);
    syncBody();
    if (focus) panel.focus({ preventScroll: true });
  };

  const hide = (id) => {
    const panel = $(id);
    panel.classList.remove('open');
    panel.inert = true; // 닫힌 패널 안의 버튼에 Tab으로 들어가지 않게
    buttonOf(id).setAttribute('aria-expanded', 'false');
    open.delete(id);
    syncBody();
  };

  /** 고정 안 한 패널만 닫는다 (except는 남김) */
  const hideFloating = (except = null) => {
    for (const id of [...open]) if (id !== except && !isPinned(id)) hide(id);
  };

  // 위젯 버튼
  for (const btn of buttons) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.panel;
      if (open.has(id)) {
        hide(id);
        return;
      }
      hideFloating(id);
      show(id);
    });
  }

  // Esc · 바깥 클릭: 고정 안 한 패널만 닫는다
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const floating = [...open].filter((id) => !isPinned(id));
    if (!floating.length) return;
    hideFloating();
    buttonOf(floating[floating.length - 1])?.focus();
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('.panel, .dock, .shortcut-dialog')) return;
    hideFloating();
  });

  for (const id of ids) {
    const panel = $(id);
    panel.addEventListener('pointerdown', () => bringToFront(id));
    setupDrag(panel, id);
    setupPin(panel, id);
  }

  /**
   * 패널의 아무 곳이나 잡고 끌어서 옮긴다.
   * 버튼 · 체크박스 · 링크 위에서는 원래 동작(클릭)을 하고, 세로 스크롤바를 잡으면 스크롤만 한다.
   */
  function setupDrag(panel, id) {
    const DRAG_THRESHOLD = 4; // 이만큼(px) 움직여야 끌기로 본다 — 살짝 떨린 클릭은 그냥 클릭
    let start = null;
    let dragging = false;

    panel.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, a, input, label, select, textarea')) return;
      // 스크롤바 위(내용 영역 오른쪽 바깥)를 누른 경우는 스크롤에 맡긴다
      const rect = panel.getBoundingClientRect();
      if (e.clientX > rect.left + panel.clientLeft + panel.clientWidth) return;
      start = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top, pointerId: e.pointerId };
      dragging = false;
      // 누르는 순간부터 마우스를 붙잡아야 빨리 끌어 패널 밖으로 나가도 계속 따라온다
      panel.setPointerCapture(e.pointerId);
      e.preventDefault(); // 끄는 동안 글자가 선택되지 않게
    });
    panel.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.pointerId) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        dragging = true;
        panel.classList.add('dragging');
      }
      const pos = place(panel, start.left + dx, start.top + dy);
      if (isPinned(id)) pins[id] = pos;
    });
    const end = () => {
      if (!start) return;
      const moved = dragging;
      start = null;
      dragging = false;
      panel.classList.remove('dragging');
      if (moved && isPinned(id)) savePins(); // 고정된 패널은 옮긴 자리가 새 고정 위치
    };
    panel.addEventListener('pointerup', end);
    panel.addEventListener('pointercancel', end);
  }

  /** 압핀: 누르면 지금 위치에 고정, 다시 누르면 고정 해제 */
  function setupPin(panel, id) {
    const pin = panel.querySelector('.pin-btn');
    const sync = () => {
      const on = isPinned(id);
      pin.setAttribute('aria-pressed', String(on));
      pin.title = on ? '위치 고정 해제' : '이 위치에 고정 (새 탭에서도 여기에 열림)';
      panel.classList.toggle('pinned', on);
    };
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isPinned(id)) {
        delete pins[id];
        hideFloating(id); // 고정을 풀면 일반 패널이 되므로 다른 일반 패널은 닫는다
      } else {
        const rect = panel.getBoundingClientRect();
        pins[id] = place(panel, rect.left, rect.top);
      }
      savePins();
      sync();
      syncBody();
    });
    sync();
  }

  // 창 크기가 바뀌면 고정 패널이 화면 밖으로 나가지 않게
  window.addEventListener('resize', () => {
    for (const id of open) if (isPinned(id)) place($(id), pins[id].left, pins[id].top);
  });

  // 새 탭을 열면 고정한 패널은 그 자리에 바로 열어 둔다
  for (const id of ids) if (isPinned(id)) show(id, { focus: false });
}
