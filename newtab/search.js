// 새 탭 검색창: 마우스 이동으로 등장(prd.md F2) + 자동 완성 목록(prd.md F7)
// 검색 기록은 보여 주지도, 저장하지도 않는다 (사용자 결정, 2026-12-04)

import { el, replaceChildren } from '../lib/dom.js';
import { KEYS } from '../lib/storage.js';
import { getSuggestions } from '../lib/suggest-api.js';

const REVEAL_DISTANCE = 40; // 손떨림 같은 작은 움직임은 무시하기 위한 누적 거리(px)
const MAX_ITEMS = 8;
const SUGGEST_DELAY = 150; // 글자마다 요청하지 않도록 입력이 잠깐 멈추면 요청

const $ = (id) => document.getElementById(id);

/** 마우스를 누적 40px 이상 움직이면 onReveal()을 한 번 부른다 */
function watchMouse(onReveal) {
  let moved = 0;
  let last = null;
  function onMove(e) {
    if (last) moved += Math.hypot(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
    if (moved < REVEAL_DISTANCE) return;
    document.removeEventListener('mousemove', onMove);
    onReveal();
  }
  document.addEventListener('mousemove', onMove);
}

/**
 * @param {{ onReveal?: () => void }} options 검색창이 나타날 때 함께 보여 줄 것 (바로가기)
 */
export function setupSearch({ onReveal } = {}) {
  const form = $('search');
  const input = $('search-input');
  const list = $('search-suggest');

  let items = [];
  let active = -1; // 키보드로 고른 항목 (-1 = 없음)
  let typed = ''; // 화살표로 항목을 고르기 전에 직접 입력한 글자
  let timer = null;
  let controller = null;

  // 이전 버전에서 저장해 둔 검색 기록은 더 이상 쓰지 않으므로 지운다
  chrome.storage.local.remove(KEYS.SEARCH_HISTORY);

  watchMouse(() => {
    form.classList.add('show');
    form.setAttribute('aria-hidden', 'false');
    input.tabIndex = 0;
    onReveal?.();
    // 새 탭은 주소창이 포커스를 갖고 있어 바로 입력되지 않을 수 있다 — 그 경우 클릭하면 입력 가능
    input.focus({ preventScroll: true });
  });

  const cancelPending = () => {
    clearTimeout(timer);
    controller?.abort();
  };

  const close = () => {
    items = [];
    active = -1;
    draw();
  };

  const runSearch = (text) => {
    const q = text.trim();
    if (!q) return;
    close();
    chrome.search.query({ text: q, disposition: 'CURRENT_TAB' });
  };

  function draw() {
    const open = items.length > 0;
    form.classList.toggle('suggest-open', open);
    input.setAttribute('aria-expanded', String(open));
    if (active >= 0) input.setAttribute('aria-activedescendant', `suggest-${active}`);
    else input.removeAttribute('aria-activedescendant');
    replaceChildren(list, items.map((text, i) => el('li', {
      id: `suggest-${i}`,
      class: `suggest-item${i === active ? ' active' : ''}`,
      role: 'option',
      'aria-selected': String(i === active),
      onclick: () => runSearch(text),
    },
    el('span', { class: 'suggest-icon', 'aria-hidden': 'true' }, '⌕'),
    el('span', { class: 'suggest-text' }, text))));
  }

  /** 입력값에 맞춰 추천 검색어를 다시 받는다 (빈 칸이면 목록을 닫는다) */
  function update() {
    typed = input.value;
    active = -1;
    cancelPending();
    const q = typed.trim();
    if (!q) {
      close();
      return;
    }
    timer = setTimeout(async () => {
      controller = new AbortController();
      const { signal } = controller;
      const suggestions = await getSuggestions(q, signal);
      if (signal.aborted || input.value.trim() !== q) return; // 그 사이에 더 입력했으면 버린다
      items = suggestions.slice(0, MAX_ITEMS);
      draw();
    }, SUGGEST_DELAY);
  }

  /** 화살표로 항목을 고르면 입력칸에도 그 글자를 넣는다 (구글 검색창과 같은 방식) */
  function move(step) {
    if (!items.length) return;
    const count = items.length;
    // -1(직접 입력한 글자)도 순환에 넣는다
    active = ((active + 1 + step + count + 1) % (count + 1)) - 1;
    input.value = active >= 0 ? items[active] : typed;
    draw();
  }

  input.addEventListener('input', update);
  input.addEventListener('focus', () => { if (input.value.trim()) update(); });
  input.addEventListener('blur', () => {
    cancelPending();
    close();
  });

  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return; // 한글 조합 중의 키 입력은 무시
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Escape' && items.length) {
      e.preventDefault();
      e.stopPropagation(); // 열린 패널까지 함께 닫히지 않게
      input.value = typed;
      close();
    }
  });

  // 목록을 누르는 순간 입력칸 blur로 목록이 먼저 닫히지 않게
  list.addEventListener('mousedown', (e) => e.preventDefault());

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch(input.value);
  });
}
