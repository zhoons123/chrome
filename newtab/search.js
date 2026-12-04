// 새 탭 검색창: 마우스 이동으로 등장(prd.md F2) + 검색 기록 · 자동 완성 목록(prd.md F7)

import { el, replaceChildren } from '../lib/dom.js';
import { getHistory, addHistory, removeHistory } from '../lib/search-history.js';
import { getSuggestions } from '../lib/suggest-api.js';

const REVEAL_DISTANCE = 40; // 손떨림 같은 작은 움직임은 무시하기 위한 누적 거리(px)
const MAX_ITEMS = 8;
const MAX_HISTORY_WHEN_TYPING = 3; // 글자를 입력했을 때는 기록보다 추천 검색어를 더 많이 보여 준다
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

/** 기록과 추천을 합쳐 중복 없이 최대 8개 */
function mergeItems(history, suggestions) {
  const seen = new Set();
  const items = [];
  for (const [kind, list] of [['history', history], ['suggest', suggestions]]) {
    for (const text of list) {
      const key = text.toLowerCase();
      if (seen.has(key) || items.length >= MAX_ITEMS) continue;
      seen.add(key);
      items.push({ kind, text });
    }
  }
  return items;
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

  watchMouse(() => {
    form.classList.add('show');
    form.setAttribute('aria-hidden', 'false');
    input.tabIndex = 0;
    onReveal?.();
    // 새 탭은 주소창이 포커스를 갖고 있어 바로 입력되지 않을 수 있다 — 그 경우 클릭하면 입력 가능
    input.focus({ preventScroll: true });
  });

  const close = () => {
    items = [];
    active = -1;
    draw();
  };

  const runSearch = async (text) => {
    const q = text.trim();
    if (!q) return;
    close();
    await addHistory(q); // 현재 탭이 검색 결과로 바뀌기 전에 기록부터 저장
    chrome.search.query({ text: q, disposition: 'CURRENT_TAB' });
  };

  function draw() {
    const open = items.length > 0;
    form.classList.toggle('suggest-open', open);
    input.setAttribute('aria-expanded', String(open));
    if (active >= 0) input.setAttribute('aria-activedescendant', `suggest-${active}`);
    else input.removeAttribute('aria-activedescendant');
    replaceChildren(list, items.map((item, i) => drawItem(item, i)));
  }

  function drawItem(item, i) {
    const isHistory = item.kind === 'history';
    return el('li', {
      id: `suggest-${i}`,
      class: `suggest-item${i === active ? ' active' : ''}`,
      role: 'option',
      'aria-selected': String(i === active),
      onclick: () => runSearch(item.text),
    },
    el('span', { class: 'suggest-icon', 'aria-hidden': 'true' }, isHistory ? '🕘' : '⌕'),
    el('span', { class: 'suggest-text' }, item.text),
    isHistory && el('button', {
      class: 'suggest-remove',
      type: 'button',
      tabindex: '-1',
      title: '기록에서 삭제',
      'aria-label': `검색 기록에서 ${item.text} 삭제`,
      onclick: async (e) => {
        e.stopPropagation(); // 항목 클릭(검색)으로 번지지 않게
        await removeHistory(item.text);
        update();
      },
    }, '×'));
  }

  /** 입력값에 맞춰 목록을 다시 만든다 */
  async function update() {
    typed = input.value;
    active = -1;
    const q = typed.trim();
    const history = await getHistory();

    clearTimeout(timer);
    controller?.abort();

    if (!q) {
      // 빈 검색창을 누르면 최근 검색 기록만
      items = mergeItems(history, []);
      draw();
      return;
    }

    const lower = q.toLowerCase();
    const matched = history.filter((h) => h.toLowerCase().includes(lower)).slice(0, MAX_HISTORY_WHEN_TYPING);
    items = mergeItems(matched, []);
    draw();

    timer = setTimeout(async () => {
      controller = new AbortController();
      const { signal } = controller;
      const suggestions = await getSuggestions(q, signal);
      if (signal.aborted || input.value.trim() !== q) return; // 그 사이에 더 입력했으면 버린다
      items = mergeItems(matched, suggestions);
      draw();
    }, SUGGEST_DELAY);
  }

  /** 화살표로 항목을 고르면 입력칸에도 그 글자를 넣는다 (구글 검색창과 같은 방식) */
  function move(step) {
    if (!items.length) return;
    const count = items.length;
    // -1(직접 입력한 글자)도 순환에 넣는다
    active = ((active + 1 + step + count + 1) % (count + 1)) - 1;
    input.value = active >= 0 ? items[active].text : typed;
    draw();
  }

  input.addEventListener('focus', update);
  input.addEventListener('click', () => { if (!items.length) update(); });
  input.addEventListener('input', update);
  input.addEventListener('blur', () => {
    clearTimeout(timer);
    controller?.abort();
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
