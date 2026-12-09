// 구글 바로가기 (prd.md F16): 오른쪽 위 공유 · Google 앱(점 9개) · 계정 버튼.
// 진짜 Google 계정 창은 구글 새 탭에서만 뜨므로 같은 모양의 바로가기로 만든다 — 권한 추가 없음.
// 앱 창의 "내 즐겨찾기"는 연필 버튼으로 고치고 순서를 chrome.storage.local에 둔다.

import { el } from '../lib/dom.js';
import { faviconUrl } from '../lib/shortcuts.js';
import { KEYS, getValue, setValue } from '../lib/storage.js';
import { GOOGLE_APPS, DEFAULT_FAVORITE_APPS, GOOGLE_SHARE_URL, GOOGLE_ACCOUNT_URL } from '../data/google-apps.js';

const TOAST_MS = 2000;
const APP_BY_ID = new Map(GOOGLE_APPS.map((a) => [a.id, a]));

const $ = (id) => document.getElementById(id);

let appsBtn;
let pop;
let favorites = [...DEFAULT_FAVORITE_APPS];
let editing = false;

export async function setupGoogleBar() {
  appsBtn = $('gbar-apps');
  pop = $('gbar-pop');
  if (!appsBtn || !pop) return;

  favorites = cleanFavorites(await getValue(KEYS.GOOGLE_FAVORITE_APPS, null));

  $('gbar-share')?.addEventListener('click', share);
  $('gbar-account')?.addEventListener('click', () => openTab(GOOGLE_ACCOUNT_URL));
  appsBtn.addEventListener('click', (e) => {
    e.stopPropagation(); // 바깥 클릭으로 보고 바로 닫지 않게
    if (isOpen()) close();
    else open();
  });
  pop.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { if (isOpen()) close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.stopPropagation(); // 뒤의 패널까지 닫지 않게
    close();
    appsBtn.focus();
  }, true);
  // 다른 새 탭에서 즐겨찾기를 고치면 여기도 바뀐다
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEYS.GOOGLE_FAVORITE_APPS]) return;
    favorites = cleanFavorites(changes[KEYS.GOOGLE_FAVORITE_APPS].newValue);
    if (isOpen()) draw();
  });
}

/** 저장값에서 없는 앱 · 겹친 id를 걸러 낸다 (앱 목록이 바뀌어도 깨지지 않게) */
function cleanFavorites(saved) {
  if (!Array.isArray(saved)) return [...DEFAULT_FAVORITE_APPS];
  return [...new Set(saved)].filter((id) => APP_BY_ID.has(id));
}

function isOpen() {
  return !pop.hidden;
}

function open() {
  editing = false;
  draw();
  pop.hidden = false;
  appsBtn.setAttribute('aria-expanded', 'true');
  document.documentElement.classList.add('gbar-open'); // 열린 동안 모든 카드 위로 (CSS)
}

function close() {
  pop.hidden = true;
  editing = false;
  appsBtn.setAttribute('aria-expanded', 'false');
  document.documentElement.classList.remove('gbar-open');
}

function draw() {
  const others = GOOGLE_APPS.filter((a) => !favorites.includes(a.id));
  const editBtn = el('button', {
    class: 'gbar-edit', type: 'button',
    'aria-label': editing ? '즐겨찾기 고치기 끝내기' : '즐겨찾기 고치기',
    title: editing ? '끝내기' : '즐겨찾기 고치기',
    'aria-pressed': editing ? 'true' : 'false',
    onclick: () => { editing = !editing; draw(); pop.querySelector('.gbar-edit')?.focus(); },
  }, editing ? '✓' : '✎');
  const favBox = el('section', { class: 'gbar-favs' + (editing ? ' editing' : '') },
    el('div', { class: 'gbar-favs-head' }, el('h2', { class: 'gbar-title' }, '내 즐겨찾기'), editBtn),
    favorites.length
      ? el('ul', { class: 'gbar-grid' }, ...favorites.map((id) => appTile(APP_BY_ID.get(id), 'remove')))
      : el('p', { class: 'gbar-empty' }, editing ? '아래 앱의 + 로 넣어 보세요' : '즐겨찾기가 비어 있어요'));
  const rest = el('ul', { class: 'gbar-grid gbar-rest' }, ...others.map((a) => appTile(a, 'add')));
  pop.replaceChildren(favBox, rest);
}

/** 앱 한 칸 — 평소엔 새 탭으로 여는 링크, 고치기 상태면 × / + 로 즐겨찾기에서 빼고 넣는다 */
function appTile(app, editAction) {
  const icon = el('img', { class: 'gbar-icon', src: faviconUrl(app.url, 64), alt: '', width: '32', height: '32' });
  const link = el('a', {
    class: 'gbar-app', href: app.url, target: '_blank', rel: 'noopener',
    onclick: (e) => { if (editing) { e.preventDefault(); toggleFavorite(app.id, editAction); } },
  }, icon, el('span', { class: 'gbar-name' }, app.name));
  const mark = editing
    ? el('button', {
      class: `gbar-mark ${editAction}`, type: 'button',
      'aria-label': `${app.name} ${editAction === 'remove' ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기'}`,
      onclick: () => toggleFavorite(app.id, editAction),
    }, editAction === 'remove' ? '×' : '+')
    : null;
  return el('li', {}, link, mark);
}

async function toggleFavorite(id, action) {
  favorites = action === 'remove' ? favorites.filter((x) => x !== id) : [...favorites, id];
  draw();
  await setValue(KEYS.GOOGLE_FAVORITE_APPS, favorites);
}

function openTab(url) {
  chrome.tabs.create({ url });
}

/** Windows 공유 창으로 Google 주소를 보내고, 공유 창을 못 쓰면 주소를 복사한다 */
async function share() {
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Google', url: GOOGLE_SHARE_URL });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return; // 사용자가 공유 창을 닫음
    }
  }
  try {
    await navigator.clipboard.writeText(GOOGLE_SHARE_URL);
    toast('링크를 복사했어요');
  } catch {
    toast('링크를 복사하지 못했어요');
  }
}

function toast(text) {
  const box = $('gbar-toast');
  if (!box) return;
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { box.hidden = true; }, TOAST_MS);
  box.onclick = () => { box.hidden = true; };
}
