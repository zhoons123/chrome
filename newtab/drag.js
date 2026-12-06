// 화면에 떠 있는 카드(위젯 패널 · 날씨 위젯)를 잡고 끌어 옮기는 공통 코드 (prd.md 4장 · F9)

/** 이만큼(px) 움직여야 끌기로 본다 — 살짝 떨린 클릭은 그냥 클릭 */
const DRAG_THRESHOLD = 4;

/** 이 요소 위에서 누르면 끌지 않고 원래 동작(클릭 · 입력)을 한다 */
const INTERACTIVE = 'button, a, input, label, select, textarea';

/** 요소를 (left, top)에 놓되 화면 밖으로 나가지 않게 맞춘다 → 실제로 놓인 위치 */
export function clampPosition(el, left, top) {
  const rect = el.getBoundingClientRect();
  const x = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - rect.width));
  const y = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - rect.height));
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
  el.style.right = 'auto';
  return { left: Math.round(x), top: Math.round(y) };
}

/** CSS에 적힌 원래 자리로 되돌린다 */
export function resetPosition(el) {
  el.style.left = '';
  el.style.top = '';
  el.style.right = '';
}

/**
 * 아무 곳이나 잡고 끌어 옮기기
 * @param {HTMLElement} el
 * @param {{ canStart?: (e: PointerEvent) => boolean, onMove?: (pos) => void, onEnd?: (moved: boolean) => void }} hooks
 */
export function makeDraggable(el, { canStart = () => true, onMove = () => {}, onEnd = () => {} } = {}) {
  let start = null;
  let dragging = false;

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest(INTERACTIVE) || !canStart(e)) return;
    const rect = el.getBoundingClientRect();
    start = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top, pointerId: e.pointerId };
    dragging = false;
    // 누르는 순간부터 마우스를 붙잡아야 빨리 끌어 카드 밖으로 나가도 계속 따라온다
    el.setPointerCapture(e.pointerId);
    e.preventDefault(); // 끄는 동안 글자가 선택되지 않게
  });
  el.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      dragging = true;
      el.classList.add('dragging');
    }
    onMove(clampPosition(el, start.left + dx, start.top + dy));
  });
  const end = () => {
    if (!start) return;
    const moved = dragging;
    start = null;
    dragging = false;
    el.classList.remove('dragging');
    onEnd(moved);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
