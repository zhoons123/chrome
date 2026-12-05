// 새 탭 바로가기 목록 (사용자가 추가·수정·삭제).
// 크롬 기본 새 탭의 "내 바로가기"는 확장 프로그램이 읽을 수 없어서, 처음 한 번만
// 자주 방문한 사이트(chrome.topSites)로 채워 두고 그 뒤로는 사용자가 직접 관리한다.

import { KEYS, getValue, setValue } from './storage.js';

export const MAX_SHORTCUTS = 10;

/** 카테고리를 고르지 않은 바로가기가 모이는 폴더 이름 */
export const DEFAULT_CATEGORY = '바로가기';
const CATEGORY_MAX_LENGTH = 20;
const RESERVED_NAMES = ['전체', DEFAULT_CATEGORY];

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** "naver.com" → "https://naver.com/" · http/https가 아니면 null */
export function normalizeUrl(input) {
  let text = String(input || '').trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** 이름이 비었을 때 주소에서 이름을 만든다: https://www.naver.com/ → naver.com */
export function titleFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export async function getShortcuts() {
  const saved = await getValue(KEYS.SHORTCUTS, null);
  if (Array.isArray(saved)) return saved;

  // 처음 한 번: 자주 방문한 사이트로 채운다
  let seed = [];
  try {
    const top = await chrome.topSites.get();
    seed = top
      .filter((s) => normalizeUrl(s.url))
      .slice(0, 8)
      .map((s) => ({ id: newId(), title: s.title || titleFromUrl(s.url), url: s.url }));
  } catch {
    // topSites를 못 읽어도 빈 목록으로 시작
  }
  await setValue(KEYS.SHORTCUTS, seed);
  return seed;
}

/** 추가(id 없음) 또는 수정(id 있음). category가 비었거나 기본 폴더면 저장하지 않는다 */
export async function saveShortcut({ id, title, url, category = '' }) {
  const list = await getShortcuts();
  const item = { id: id || newId(), title: title.trim() || titleFromUrl(url), url };
  if (category && category !== DEFAULT_CATEGORY) item.category = category;
  const i = list.findIndex((s) => s.id === item.id);
  if (i >= 0) list[i] = item;
  else if (list.length < MAX_SHORTCUTS) list.push(item);
  await setValue(KEYS.SHORTCUTS, list);
  return list;
}

export async function removeShortcut(id) {
  const list = (await getShortcuts()).filter((s) => s.id !== id);
  await setValue(KEYS.SHORTCUTS, list);
  return list;
}

/* ───────── 카테고리 (별궤도 서고의 바로가기 폴더, prd.md F10) ───────── */

export async function getCategories() {
  const list = await getValue(KEYS.SHORTCUT_CATEGORIES, []);
  return Array.isArray(list) ? list : [];
}

/** 새 카테고리. 문제가 있으면 { error: 안내 문구 } */
export async function addCategory(rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!name) return { error: '카테고리 이름을 입력하세요.' };
  if (name.length > CATEGORY_MAX_LENGTH) return { error: `이름은 ${CATEGORY_MAX_LENGTH}자까지 쓸 수 있어요.` };
  const list = await getCategories();
  if (RESERVED_NAMES.includes(name) || list.includes(name)) return { error: '이미 있는 이름이에요.' };
  list.push(name);
  await setValue(KEYS.SHORTCUT_CATEGORIES, list);
  return { name };
}

/** 카테고리를 지운다 — 그 안의 바로가기는 기본 폴더("바로가기")로 돌아간다 */
export async function removeCategory(name) {
  await setValue(KEYS.SHORTCUT_CATEGORIES, (await getCategories()).filter((c) => c !== name));
  const shortcuts = await getShortcuts();
  if (shortcuts.some((s) => s.category === name)) {
    await setValue(KEYS.SHORTCUTS, shortcuts.map(({ category, ...s }) => (category === name ? s : { ...s, category })));
  }
}

/** 폴더 버튼 순서 (끌어서 바꾼 순서). 처음엔 빈 목록 */
export async function getFolderOrder() {
  const list = await getValue(KEYS.GALLERY_FOLDER_ORDER, []);
  return Array.isArray(list) ? list : [];
}

export async function saveFolderOrder(names) {
  await setValue(KEYS.GALLERY_FOLDER_ORDER, names);
}

/** 크롬이 저장해 둔 사이트 아이콘 (manifest의 "favicon" 권한 필요) */
export function faviconUrl(pageUrl, size = 64) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', String(size));
  return u.href;
}
