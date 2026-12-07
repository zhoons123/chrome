// 탭 복원 (prd.md F13): 최근 닫은 탭 · 창을 chrome.sessions로 읽어 팝오버로 보여 주고, 누르면 그대로 되살린다.
// Ctrl+Shift+T를 몰라도 마우스로 바로 — 목록 맨 위가 가장 최근에 닫은 것이다.

import { el, svgEl } from '../lib/dom.js';
import { faviconUrl } from '../lib/shortcuts.js';

const MAX_ITEMS = 5; // 팝오버에 보여 줄 개수 (prd.md F13 — 3~5개 중 5개)

let btn;
let pop;
let list;

const $ = (id) => document.getElementById(id);

export function setupRestore() {
  btn = $('restore-open');
  pop = $('restore-pop');
  list = $('restore-list');
  if (!btn || !pop || !chrome.sessions) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation(); // 바깥 클릭으로 보고 바로 닫지 않게 (panels.js의 바깥 클릭도 건드리지 않음)
    if (isOpen()) close();
    else open(e.detail === 0); // detail 0 = 키보드(Enter · Space)로 누름
  });
  // 팝오버 안 클릭은 바깥 클릭으로 보지 않는다
  pop.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { if (isOpen()) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.stopPropagation();
    close();
    btn.focus();
  }, true);
  // 열려 있는 동안 다른 탭을 닫으면 목록도 바로 바뀐다
  chrome.sessions.onChanged.addListener(() => { if (isOpen()) draw(); });
}

function isOpen() {
  return !pop.hidden;
}

async function open(byKeyboard = false) {
  await draw();
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  // 키보드로 열었을 때만 첫 항목으로 — 마우스로 열면 포커스 강조와 마우스 강조가 겹쳐 보이지 않게
  if (byKeyboard) list.querySelector('button')?.focus({ preventScroll: true });
}

function close() {
  pop.hidden = true;
  btn.setAttribute('aria-expanded', 'false');
}

/** 이 새 탭 자신(확장 프로그램 페이지 · chrome://newtab)은 되살려도 의미가 없어 뺀다 */
function isOwnPage(url = '') {
  return url.startsWith(chrome.runtime.getURL('')) || url.startsWith('chrome://newtab');
}

async function recentEntries() {
  // 넉넉히 받아 이 새 탭 자신을 빼고 앞에서 5개
  const sessions = await chrome.sessions.getRecentlyClosed({ maxResults: 25 });
  return sessions
    .filter((s) => (s.tab ? !isOwnPage(s.tab.url) : s.window?.tabs?.length))
    .slice(0, MAX_ITEMS);
}

async function draw() {
  let entries = [];
  try {
    entries = await recentEntries();
  } catch {
    entries = [];
  }
  if (!entries.length) {
    list.replaceChildren(el('li', { class: 'restore-empty' }, '최근에 닫은 탭이 없어요'));
    return;
  }
  list.replaceChildren(...entries.map((s) => el('li', null, entryButton(s))));
}

function entryButton(session) {
  const { tab, window: win } = session;
  const title = tab ? (tab.title || tab.url) : `창 · 탭 ${win.tabs.length}개`;
  const sub = tab ? hostOf(tab.url) : (win.tabs[0]?.title || hostOf(win.tabs[0]?.url));
  const sessionId = tab ? tab.sessionId : win.sessionId;
  return el('button', {
    class: 'restore-item', type: 'button', title: tab?.url || title,
    onclick: () => restore(sessionId),
  },
  tab ? el('img', { class: 'restore-fav', src: faviconUrl(tab.url, 32), alt: '', width: 18, height: 18 }) : windowIcon(),
  el('span', { class: 'restore-text' },
    el('span', { class: 'restore-title' }, title),
    sub ? el('span', { class: 'restore-sub' }, sub) : null),
  el('span', { class: 'restore-ago' }, agoLabel(session.lastModified)));
}

async function restore(sessionId) {
  close();
  try {
    await chrome.sessions.restore(sessionId);
  } catch {
    // 이미 다른 곳에서 되살려 목록에서 사라졌으면 조용히 넘어간다
  }
}

function hostOf(url = '') {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** lastModified는 초 단위 */
function agoLabel(sec) {
  if (!sec) return '';
  const min = Math.floor((Date.now() / 1000 - sec) / 60);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`;
}

function windowIcon() {
  return svgEl('svg', { class: 'restore-fav', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('rect', { x: 3.5, y: 5, width: 17, height: 14, rx: 2 }),
    svgEl('path', { d: 'M3.5 9h17' }));
}
