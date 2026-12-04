// 새 탭 바로가기 목록 화면: 타일 그리기 + 추가·수정·삭제 창 (prd.md F7)

import { el, replaceChildren } from '../lib/dom.js';
import { KEYS } from '../lib/storage.js';
import {
  MAX_SHORTCUTS, getShortcuts, saveShortcut, removeShortcut, normalizeUrl, titleFromUrl, faviconUrl,
} from '../lib/shortcuts.js';

const $ = (id) => document.getElementById(id);

/** 아이콘을 못 불러오면 이름 첫 글자로 대신한다 */
function shortcutIcon(item) {
  const letter = el('span', { class: 'shortcut-letter', 'aria-hidden': 'true' },
    (item.title || titleFromUrl(item.url)).trim().charAt(0).toUpperCase());
  const img = el('img', { src: faviconUrl(item.url), alt: '', width: '28', height: '28', loading: 'lazy' });
  img.addEventListener('error', () => img.replaceWith(letter), { once: true });
  return el('span', { class: 'shortcut-icon' }, img);
}

function shortcutTile(item, onEdit) {
  return el('li', { class: 'shortcut-cell' },
    // 일반 링크로 두어야 가운데 클릭·Ctrl+클릭으로 새 탭에서 열 수 있다
    el('a', { class: 'shortcut', href: item.url, title: item.url },
      shortcutIcon(item),
      el('span', { class: 'shortcut-title' }, item.title)),
    el('button', {
      class: 'shortcut-edit',
      type: 'button',
      title: '바로가기 수정',
      'aria-label': `${item.title} 바로가기 수정`,
      onclick: () => onEdit(item),
    }, '⋯'));
}

function addTile(onAdd) {
  return el('li', { class: 'shortcut-cell' },
    el('button', { class: 'shortcut shortcut-add', type: 'button', onclick: onAdd },
      el('span', { class: 'shortcut-icon', 'aria-hidden': 'true' }, '+'),
      el('span', { class: 'shortcut-title' }, '바로가기 추가')));
}

/** 추가·수정 창 (<dialog>) */
function setupDialog() {
  const dialog = $('shortcut-dialog');
  const form = $('shortcut-form');
  const titleInput = $('shortcut-title');
  const urlInput = $('shortcut-url');
  const error = $('shortcut-error');
  const removeBtn = $('shortcut-remove');
  let editingId = null;

  const open = (item = null) => {
    editingId = item?.id ?? null;
    $('shortcut-dialog-title').textContent = item ? '바로가기 수정' : '바로가기 추가';
    titleInput.value = item?.title ?? '';
    urlInput.value = item?.url ?? '';
    error.textContent = '';
    removeBtn.hidden = !item;
    dialog.showModal();
    (item ? titleInput : urlInput).focus();
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = normalizeUrl(urlInput.value);
    if (!url) {
      error.textContent = 'http:// 또는 https:// 로 시작하는 올바른 주소를 입력하세요.';
      urlInput.focus();
      return;
    }
    await saveShortcut({ id: editingId, title: titleInput.value, url });
    dialog.close();
  });

  removeBtn.addEventListener('click', async () => {
    if (editingId) await removeShortcut(editingId);
    dialog.close();
  });

  $('shortcut-cancel').addEventListener('click', () => dialog.close());
  // 창 바깥(어두운 부분)을 누르면 닫는다
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  return open;
}

export async function setupShortcuts() {
  const listEl = $('shortcut-list');
  const openDialog = setupDialog();

  const draw = async () => {
    const items = await getShortcuts();
    replaceChildren(listEl,
      items.map((item) => shortcutTile(item, openDialog)),
      items.length < MAX_SHORTCUTS && addTile(() => openDialog()));
  };

  await draw();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEYS.SHORTCUTS]) draw();
  });
}

/** 검색창과 함께 나타나게 한다 */
export function revealShortcuts() {
  const section = $('shortcuts');
  section.classList.add('show');
  section.removeAttribute('aria-hidden');
  section.inert = false;
}
