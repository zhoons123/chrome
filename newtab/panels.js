// 가운데 위젯 버튼(.quick) → 오른쪽 위에 패널 열기/닫기 + 헤더(제목 줄)를 잡고 끌어서 옮기기 + 압핀으로 위치 고정 (prd.md 4장)
//
// - 고정 안 한 패널: 한 번에 하나만 열린다. 같은 버튼 · 바깥 클릭 · Esc로 닫힘. 닫으면 다음엔 기본 위치에서 열림
// - 압핀으로 고정한 패널: 새 탭을 열 때마다 고정한 위치에 열려 있다 (직접 닫은 것은 다시 열 때까지 닫힌 채).
//   다른 버튼 · 바깥 클릭 · Esc로 닫히지 않고, 자기 버튼을 다시 눌렀을 때만 닫힌다
// - 고정 위치는 chrome.storage.local에 { 패널 id: { left, top } }로 저장

import { KEYS, getValue, setValue } from '../lib/storage.js';
import { makeDraggable, clampPosition, resetPosition } from './drag.js';

const $ = (id) => document.getElementById(id);
const Z_BASE = 19; // 패널끼리의 앞뒤 순서는 19부터 (설정 버튼은 그보다 위)

export async function setupPanels() {
  const buttons = [...document.querySelectorAll('.quick-btn[data-panel]')];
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
  const place = clampPosition;
  const resetPlace = resetPosition;

  const syncBody = () => {
    // 버튼 이름표는 고정 안 한 패널이 열려 있을 때만 숨긴다 (고정 패널은 늘 떠 있으므로)
    const floating = [...open].some((id) => !isPinned(id));
    document.body.classList.toggle('panel-open', floating);
  };

  const show = (id, { focus = true } = {}) => {
    const panel = $(id);
    if (pins[id]?.closed) {
      delete pins[id].closed; // X 버튼으로 껐던 고정 패널을 다시 켰다 → 다음 새 탭부터 다시 열려 있게
      savePins();
    }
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
        // 고정한 패널도 직접 닫았으면 새 탭에서 다시 뜨지 않게 — 자리는 기억한다 (사용자 결정, 2026-12-14)
        // 처음 안내(tour.js)의 시연 클릭은 저장하지 않는다
        if (isPinned(id) && !document.documentElement.classList.contains('tour')) {
          pins[id] = { ...pins[id], closed: true };
          savePins();
        }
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
  // 패널 안에서 누르고 바깥에서 뗀 것(글자 선택 끌기 등)은 바깥 클릭이 아니다
  let downInside = false;
  document.addEventListener('pointerdown', (e) => {
    // 모달(dialog: 바로가기 창 · 캐릭터 상세)도 패널에서 연 것이라 안쪽으로 본다
    downInside = e.composedPath().some((n) => n instanceof Element && n.matches('.panel, dialog'));
  }, true);
  document.addEventListener('click', (e) => {
    if (downInside) return;
    // 위젯 버튼은 .quick 밖(검색창 밑 밸패 버튼, 2026-12-11)에도 있어 버튼 자체도 안쪽으로 본다
    // composedPath: 누른 버튼이 클릭 처리 중에 다시 그려져 문서에서 빠져도(거래소 패널 등) 패널 안 클릭으로 본다
    const inside = e.composedPath().some((n) => n instanceof Element && n.matches('.panel, .dock, .quick, .quick-btn[data-panel], dialog'));
    if (inside) return;
    hideFloating();
  });

  for (const id of ids) {
    const panel = $(id);
    panel.addEventListener('pointerdown', () => bringToFront(id));
    setupDrag(panel, id);
    setupPin(panel, id);
  }

  /**
   * 헤더(제목 줄 .widget-head)를 잡고 끌어서 옮긴다 (newtab/drag.js, 사용자 결정 2026-12-06 — 예전엔 아무 곳이나).
   * 내용 영역은 끌리지 않아 글자 선택 · 스크롤이 그대로 되고, 헤더 안 버튼(새로고침 · 압핀)은 원래대로 클릭.
   */
  function setupDrag(panel, id) {
    makeDraggable(panel, {
      canStart: (e) => Boolean(e.target.closest('.widget-head')),
      onMove: (pos) => {
        if (isPinned(id)) pins[id] = pos;
      },
      onEnd: (moved) => {
        if (moved && isPinned(id)) savePins(); // 고정된 패널은 옮긴 자리가 새 고정 위치
      },
      // 6시 방향 X 버튼에 놓으면 패널을 끈다 — 위젯 버튼은 꺼진 상태, 압핀 고정은 그대로 (사용자 결정, 2026-12-07)
      onDrop: (from) => {
        if (isPinned(id)) {
          pins[id] = { ...from, closed: true }; // 고정 위치는 끌기 전 그대로, 새 탭을 열어도 닫힌 채로
          savePins();
        }
        hide(id);
      },
    });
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

  // 모두 닫기 (close-all.js): 6시 X 버튼으로 끈 것과 같은 규칙 — 고정 패널은 자리를 기억한 채 닫힌 상태로
  document.addEventListener('loa-close-all', () => {
    if (!open.size) return;
    let changed = false;
    for (const id of [...open]) {
      if (isPinned(id)) { pins[id] = { ...pins[id], closed: true }; changed = true; }
      hide(id);
    }
    if (changed) savePins();
  });

  // 위젯 커스터마이징(launcher-view.js)에서 버튼을 뺀 위젯: 모두 닫기와 같은 규칙으로 그 패널만 닫는다
  document.addEventListener('loa-close-panel', (e) => {
    const id = e.detail;
    if (!ids.includes(id)) return;
    if (isPinned(id)) { pins[id] = { ...pins[id], closed: true }; savePins(); }
    if (open.has(id)) hide(id);
  });

  // 다시 열기 (close-all.js): 닫기 전 패널을 같은 자리에 — 고정 패널은 show()가 닫힌 표시를 풀고 고정 자리에 연다
  document.addEventListener('loa-reopen-all', (e) => {
    for (const { id, left, top } of e.detail?.panels || []) {
      // 그사이 위젯 커스터마이징에서 버튼을 뺀 패널은 닫을 곳이 없으므로 열지 않는다
      if (!ids.includes(id) || buttonOf(id).hasAttribute('data-unused')) continue;
      show(id, { focus: false });
      if (!isPinned(id)) place($(id), left, top); // 고정 안 한 패널도 옮겨 두었던 자리 그대로
    }
  });

  // 창 크기가 바뀌면 고정 패널이 화면 밖으로 나가지 않게
  window.addEventListener('resize', () => {
    for (const id of open) if (isPinned(id)) place($(id), pins[id].left, pins[id].top);
  });

  // 새 탭을 열면 고정한 패널은 그 자리에 바로 열어 둔다 (X 버튼으로 끈 패널은 닫힌 채로)
  for (const id of ids) if (isPinned(id) && !pins[id].closed) show(id, { focus: false });
}
