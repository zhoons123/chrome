// 화면에 떠 있는 카드(위젯 패널 · 날씨 위젯)를 잡고 끌어 옮기는 공통 코드 (prd.md 4장 · F9)
// 6시 방향 X 버튼은 스티커(sticker-view.js)도 showDropZone · trackDropZone · hideDropZone · dropGone으로 같이 쓴다

/** 이만큼(px) 움직여야 끌기로 본다 — 살짝 떨린 클릭은 그냥 클릭 */
const DRAG_THRESHOLD = 4;

/** 이 요소 위에서 누르면 끌지 않고 원래 동작(클릭 · 입력)을 한다 */
const INTERACTIVE = 'button, a, input, label, select, textarea';

/**
 * 카드 아래쪽은 브라우저 밑으로 내려가도 된다 (나간 부분은 잘려 안 보임, 사용자 결정 2026-12-07).
 * 다만 다시 잡아 올릴 수 있게 위쪽 이만큼(px — 패널 제목 줄 높이쯤)은 화면 안에 남긴다.
 */
const KEEP_VISIBLE = 56;

/**
 * 카드 테두리(바깥 금테 ~ 안쪽 테두리선)를 잡아도 끈다 (사용자 결정, 2026-12-07).
 * 바깥 2px 테두리 + 안쪽 선(6px 안 · 1.5px)까지 덮도록 가장자리에서 이만큼(px).
 */
const EDGE_GRAB = 10;
/** 크기를 바꾸는 카드(메모)의 네 모서리 손잡이(.card-resize)는 끌기 대신 크기 조절로 남긴다 (사용자 결정, 2026-12-11) */
const RESIZE_HANDLE = '.card-resize';

/** 이 점이 카드 테두리 위인지 — 스크롤바 · 크기 조절 모서리는 빼고 */
function onGrabEdge(el, x, y) {
  const r = el.getBoundingClientRect();
  const dx = x - r.left;
  const dy = y - r.top;
  if (dx < 0 || dy < 0 || dx > r.width || dy > r.height) return false;
  // 세로 스크롤바 위(테두리 안쪽 · 내용 오른쪽)는 스크롤에 양보
  const scrollbarLeft = el.clientLeft + el.clientWidth;
  if (dx > scrollbarLeft && dx < r.width - el.clientLeft) return false;
  return dx < EDGE_GRAB || dy < EDGE_GRAB || r.width - dx < EDGE_GRAB || r.height - dy < EDGE_GRAB;
}

/** 마우스가 X 버튼 가운데에서 이만큼(px) 안에 들어오면 카드가 빨려 들어간다 */
const DROP_RADIUS = 90;
/** 놓았을 때 빨려 들어가 사라지는 시간 (CSS .drop-gone과 맞춘다) */
const DROP_GONE_MS = 260;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 끄는 동안 화면 6시 방향에 뜨는 X 버튼 (사용자 결정, 2026-12-07) — 모든 카드가 한 개를 같이 쓴다.
 * 끌기 전용 표시라 Tab으로 가지 않게 버튼이 아닌 div로 두고 화면 읽기에서도 뺀다.
 */
let dropZone = null;
function getDropZone() {
  if (dropZone) return dropZone;
  dropZone = document.createElement('div');
  dropZone.className = 'drop-zone';
  dropZone.setAttribute('aria-hidden', 'true');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
  svg.append(path);
  const label = document.createElement('span');
  label.className = 'drop-zone-label';
  dropZone.append(svg, label);
  document.body.append(dropZone);
  return dropZone;
}

/** 끌기 시작: X 버튼을 띄운다. 카드는 끄기, 스티커는 되살릴 수 없으니 "삭제"라고 알려 준다 */
export function showDropZone(label = '여기에 놓으면 끄기') {
  const zone = getDropZone();
  zone.querySelector('.drop-zone-label').textContent = label;
  zone.classList.add('show');
}

/** 끄는 중: 마우스가 X 버튼 근처면 el이 빨려 들어가는 모양으로 → 근처인지 */
export function trackDropZone(el, x, y) {
  const zone = getDropZone();
  const near = isNearDropZone(zone, x, y);
  zone.classList.toggle('near', near);
  if (near) aimAtDropZone(el, zone);
  el.classList.toggle('drop-near', near);
  return near;
}

/** 끌기 끝: X 버튼을 숨긴다 */
export function hideDropZone() {
  getDropZone().classList.remove('show', 'near');
}

/** X 버튼에 놓음: 버튼 속으로 사라진 뒤 done을 부른다 */
export function dropGone(el, done) {
  el.classList.add('drop-gone');
  setTimeout(done, reducedMotion() ? 0 : DROP_GONE_MS);
}

/** 마우스가 X 버튼 근처인지 */
function isNearDropZone(zone, x, y) {
  const r = zone.getBoundingClientRect();
  return Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) < DROP_RADIUS;
}

/** 카드 가운데에서 X 버튼 가운데까지 — 빨려 들어가는 방향 (CSS 변수 --suck-x · --suck-y) */
function aimAtDropZone(el, zone) {
  const z = zone.getBoundingClientRect();
  const cx = el.offsetLeft + el.offsetWidth / 2;
  const cy = el.offsetTop + el.offsetHeight / 2;
  el.style.setProperty('--suck-x', `${Math.round(z.left + z.width / 2 - cx)}px`);
  el.style.setProperty('--suck-y', `${Math.round(z.top + z.height / 2 - cy)}px`);
}

/** 빨려 들어간 효과를 끄면서 지운다 — 되돌아오는 움직임이 보이지 않게 */
function clearSuck(el) {
  el.style.transition = 'none';
  el.classList.remove('drop-near', 'drop-gone');
  el.style.removeProperty('--suck-x');
  el.style.removeProperty('--suck-y');
  void el.offsetWidth; // 지금 상태를 한 번 그리게 해 transition 없이 바뀌게
  el.style.transition = '';
}

/** 요소를 (left, top)에 놓되 좌우 · 위로는 화면 밖으로 나가지 않게 맞춘다 (아래로는 KEEP_VISIBLE만 남기면 됨) → 실제로 놓인 위치 */
export function clampPosition(el, left, top) {
  // 원래 크기로 잰다 — X 버튼 쪽으로 빨려 들며 작아진 동안(scale)에도 화면 밖으로 밀리지 않게
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const x = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - width));
  const y = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - Math.min(height, KEEP_VISIBLE)));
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
 * onDrop을 주면 끄는 동안 6시 방향에 X 버튼이 뜨고, 그 위에서 놓으면 카드는 끌기 전 자리로 돌아간 뒤
 * onDrop(끌기 전 위치)이 불린다 (이때 onEnd는 부르지 않는다 — 압핀 위치를 X 버튼 자리로 저장하지 않게).
 * @param {{ canStart?: (e: PointerEvent) => boolean, onMove?: (pos) => void, onEnd?: (moved: boolean) => void, onDrop?: (startPos: { left: number, top: number }) => void }} hooks
 */
export function makeDraggable(el, { canStart = () => true, onMove = () => {}, onEnd = () => {}, onDrop = null } = {}) {
  let start = null;
  let dragging = false;
  let near = false;

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest(INTERACTIVE) || e.target.closest(RESIZE_HANDLE)) return;
    if (!canStart(e) && !onGrabEdge(el, e.clientX, e.clientY)) return; // 제목 줄 등이 아니어도 테두리면 끈다
    const rect = el.getBoundingClientRect();
    start = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top, pointerId: e.pointerId };
    dragging = false;
    // 누르는 순간부터 마우스를 붙잡아야 빨리 끌어 카드 밖으로 나가도 계속 따라온다
    el.setPointerCapture(e.pointerId);
    e.preventDefault(); // 끄는 동안 글자가 선택되지 않게
  });
  el.addEventListener('pointermove', (e) => {
    // 끌기 전: 테두리 위면 잡는 손 커서로 알려 준다
    if (!start) {
      el.classList.toggle('edge-grab', !e.target.closest(INTERACTIVE) && !e.target.closest(RESIZE_HANDLE) && onGrabEdge(el, e.clientX, e.clientY));
      return;
    }
    if (e.pointerId !== start.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      dragging = true;
      el.classList.add('dragging');
      if (onDrop) showDropZone();
    }
    onMove(clampPosition(el, start.left + dx, start.top + dy));
    if (onDrop) near = trackDropZone(el, e.clientX, e.clientY);
  });
  const end = (e) => {
    if (!start) return;
    const moved = dragging;
    const dropped = Boolean(onDrop) && moved && near && e.type === 'pointerup';
    const from = { left: Math.round(start.left), top: Math.round(start.top) };
    start = null;
    dragging = false;
    near = false;
    el.classList.remove('dragging');
    if (onDrop) hideDropZone();
    if (!dropped) {
      el.classList.remove('drop-near');
      onEnd(moved);
      return;
    }
    // X 버튼 속으로 사라진 뒤 끈다 → 다시 켤 때를 위해 자리는 끌기 전으로
    dropGone(el, () => {
      onDrop(from);
      clearSuck(el);
      clampPosition(el, from.left, from.top);
    });
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', () => { if (!start) el.classList.remove('edge-grab'); });
}
