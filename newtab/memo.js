// 메모 카드 한 장 (prd.md F12, 사용자 결정 2026-12-07)
//
// - 검색창 밑 "메모" 버튼으로 열고 닫는다. 바깥 클릭 · Esc로는 닫지 않는다 (쓰는 중에 사라지지 않게)
// - 제목 · 내용은 저장 버튼 없이 쓰는 대로 chrome.storage.local에 저장
// - 제목 줄을 잡고 끌어 옮기고, 압핀으로 위치를 고정한다 (패널과 같은 규칙)
// - 다른 카드와 달리 오른쪽 아래 모서리로 크기를 바꾼다 (CSS resize, 최소 40×40)

import { KEYS, getValue, setValue } from '../lib/storage.js';
import { makeDraggable, clampPosition, resetPosition } from './drag.js';

/** 이만큼(ms) 쓰기를 멈추면 저장 — 한 글자마다 저장하지 않게 */
const SAVE_DELAY = 400;
/** 크기를 바꾸는 동안 계속 저장하지 않게 */
const SIZE_SAVE_DELAY = 300;

const $ = (id) => document.getElementById(id);

export async function setupMemo() {
  const card = $('memo');
  const openBtn = $('memo-open');
  const title = $('memo-title');
  const body = $('memo-body');
  const pinBtn = card.querySelector('.pin-btn');

  const [memo, savedPin, size] = await Promise.all([
    getValue(KEYS.MEMO, { title: '', body: '' }),
    getValue(KEYS.MEMO_PIN, null),
    getValue(KEYS.MEMO_SIZE, null),
  ]);
  let pinned = savedPin; // { left, top, closed? } — 없으면 처음 자리
  title.value = memo.title || '';
  body.value = memo.body || '';
  if (size) {
    card.style.width = `${size.width}px`;
    card.style.height = `${size.height}px`;
  }

  /* ───── 저절로 저장 ───── */
  let saveTimer = 0;
  const saveNow = () => {
    clearTimeout(saveTimer);
    saveTimer = 0;
    return setValue(KEYS.MEMO, { title: title.value, body: body.value });
  };
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DELAY);
  };
  const flush = () => { if (saveTimer) saveNow(); };
  for (const field of [title, body]) {
    field.addEventListener('input', saveSoon);
    field.addEventListener('blur', flush);
  }
  window.addEventListener('pagehide', flush); // 새 탭을 닫기 직전에 쓴 글자까지
  // 제목에서 Enter = 내용으로 (input이라 줄바꿈은 없다)
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      body.focus();
    }
  });
  // 다른 새 탭에서 쓴 내용도 반영 — 지금 쓰고 있는 칸은 덮지 않는다
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEYS.MEMO]) return;
    const next = changes[KEYS.MEMO].newValue || { title: '', body: '' };
    if (document.activeElement !== title) title.value = next.title || '';
    if (document.activeElement !== body) body.value = next.body || '';
  });

  /* ───── 열기 · 닫기 ───── */
  const isOpen = () => card.classList.contains('open');
  const savePin = () => setValue(KEYS.MEMO_PIN, pinned);

  const show = ({ focus = true } = {}) => {
    if (pinned?.closed) {
      delete pinned.closed; // 끌어서 껐던 고정 메모를 다시 켰다 → 다음 새 탭부터 다시 열려 있게
      savePin();
    }
    if (pinned) clampPosition(card, pinned.left, pinned.top);
    else resetPosition(card); // 고정 안 한 메모는 늘 처음 자리에서
    card.classList.add('open');
    card.inert = false;
    openBtn.setAttribute('aria-expanded', 'true');
    if (focus) (title.value ? body : title).focus({ preventScroll: true });
  };
  const hide = () => {
    flush();
    card.classList.remove('open');
    card.inert = true;
    openBtn.setAttribute('aria-expanded', 'false');
  };
  openBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen()) hide();
    else show();
  });

  /* ───── 끌기 · 압핀 ───── */
  const syncPin = () => {
    pinBtn.setAttribute('aria-pressed', String(Boolean(pinned)));
    pinBtn.title = pinned ? '위치 고정 해제' : '이 위치에 고정 (새 탭에서도 여기에 열림)';
    card.classList.toggle('pinned', Boolean(pinned));
  };
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (pinned) {
      pinned = null;
    } else {
      const rect = card.getBoundingClientRect();
      pinned = clampPosition(card, rect.left, rect.top);
    }
    savePin();
    syncPin();
  });
  makeDraggable(card, {
    // 제목 줄만 잡고 끈다 — 제목 글자(input)는 drag.js가 눌러서 고치는 칸으로 둔다
    canStart: (e) => Boolean(e.target.closest('.widget-head')),
    onMove: (pos) => {
      if (pinned) pinned = { ...pos };
    },
    onEnd: (moved) => {
      if (moved && pinned) savePin(); // 고정된 채로 옮기면 새 고정 위치
    },
    // 6시 방향 X 버튼에 놓으면 닫는다 — 압핀 고정은 그대로, 위치는 끌기 전 자리 (패널과 같음)
    onDrop: (from) => {
      if (pinned) {
        pinned = { ...from, closed: true };
        savePin();
      }
      hide();
    },
  });
  syncPin();

  /* ───── 크기 조절 (CSS resize) → 저장 ───── */
  let sizeTimer = 0;
  let lastSize = size ? `${size.width}x${size.height}` : '';
  new ResizeObserver(() => {
    if (!isOpen()) return; // 닫혀 있거나 빨려 들어가는 중의 크기는 저장하지 않는다
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const key = `${width}x${height}`;
    if (key === lastSize || !width || !height) return;
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(() => {
      lastSize = key;
      setValue(KEYS.MEMO_SIZE, { width, height });
    }, SIZE_SAVE_DELAY);
  }).observe(card);

  window.addEventListener('resize', () => {
    if (pinned && isOpen()) clampPosition(card, pinned.left, pinned.top);
  });

  // 새 탭을 열면 고정한 메모는 그 자리에 열어 둔다 (끌어서 끈 것은 닫힌 채로)
  if (pinned && !pinned.closed) show({ focus: false });
}
