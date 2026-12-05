// 바로가기 추가·수정·삭제 창 (prd.md F7)
//
// 바로가기 목록은 검색창 아래 타일로 두지 않고 별궤도 서고(newtab/gallery.js) 안에서
// 즐겨찾기와 함께 카드로 보여 준다 (사용자 결정, 2026-12-05). 여기서는 창만 다룬다:
// 서고 위쪽 "+ 바로가기" 버튼 → 추가, 바로가기 카드의 ⋯ 버튼 → 수정·삭제(카테고리도 여기서 고름).
// "+ 카테고리" 버튼 → 바로가기를 담을 새 카테고리(폴더) 만들기 (prd.md F10).

import { saveShortcut, removeShortcut, normalizeUrl, getCategories, addCategory, DEFAULT_CATEGORY } from '../lib/shortcuts.js';
import { el, replaceChildren } from '../lib/dom.js';

const $ = (id) => document.getElementById(id);

let openDialog = () => {};
let openCatDialog = () => {};

/** 바로가기 창 열기 — item이 있으면 수정, 없으면 추가 */
export function openShortcutDialog(item = null) {
  openDialog(item);
}

/** 카테고리 만들기 창 열기 */
export function openCategoryDialog() {
  openCatDialog();
}

export function setupShortcuts() {
  setupShortcutDialog();
  setupCategoryDialog();
}

function setupShortcutDialog() {
  const dialog = $('shortcut-dialog');
  const form = $('shortcut-form');
  const titleInput = $('shortcut-title');
  const urlInput = $('shortcut-url');
  const error = $('shortcut-error');
  const removeBtn = $('shortcut-remove');
  const categorySelect = $('shortcut-category');
  let editingId = null;

  openDialog = async (item) => {
    editingId = item?.id ?? null;
    // 카테고리 고르기: 기본 폴더 + 내가 만든 카테고리
    const names = [DEFAULT_CATEGORY, ...(await getCategories())];
    replaceChildren(categorySelect, names.map((n) => el('option', { value: n }, n)));
    categorySelect.value = names.includes(item?.category) ? item.category : DEFAULT_CATEGORY;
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
    await saveShortcut({ id: editingId, title: titleInput.value, url, category: categorySelect.value });
    dialog.close();
  });

  removeBtn.addEventListener('click', async () => {
    if (editingId) await removeShortcut(editingId);
    dialog.close();
  });

  $('shortcut-cancel').addEventListener('click', () => dialog.close());
  // 창 바깥(어두운 부분)을 누르면 닫는다
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // 별궤도 서고가 열려 있을 때 Esc가 서고까지 닫지 않게 창 안에서 멈춘다
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
}

function setupCategoryDialog() {
  const dialog = $('category-dialog');
  const input = $('category-name');
  const error = $('category-error');

  openCatDialog = () => {
    input.value = '';
    error.textContent = '';
    dialog.showModal();
    input.focus();
  };

  $('category-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const result = await addCategory(input.value);
    if (result.error) {
      error.textContent = result.error;
      input.focus();
      return;
    }
    dialog.close();
  });
  $('category-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // 별궤도 서고가 열려 있을 때 Esc가 서고까지 닫지 않게
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
}

/** 검색창과 함께 "즐겨찾기 펼치기" 버튼을 나타나게 한다 */
export function revealShortcuts() {
  const section = $('shortcuts');
  section.classList.add('show');
  section.removeAttribute('aria-hidden');
  section.inert = false;
}
