// 새 탭 바로가기 목록 (사용자가 추가·수정·삭제).
// 처음엔 비어 있고 사용자가 "+ 바로가기"로 넣은 것만 둔다 — 자주 방문한 사이트(topSites)로 채우지 않는다
// (사용자 결정, 2026-12-11: 즐겨찾기 화면에는 내가 넣은 바로가기 · 즐겨찾기만)

import { KEYS, getValue, setValue } from './storage.js';

export const MAX_SHORTCUTS = 10;

/** 카테고리를 고르지 않은 바로가기가 모이는 폴더 이름 */
export const DEFAULT_CATEGORY = '바로가기';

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

/** id 앞부분에 적힌 만든 시각(ms) — 예전 id가 아니면 null */
function createdAt(s) {
  // 시각은 36진수 8글자 (지금 시각의 길이 — 뒤에 붙는 무작위 글자는 4글자보다 짧을 수 있어 앞에서 자른다)
  const m = /^s([0-9a-z]{8})/.exec(String(s?.id || ''));
  const t = m ? parseInt(m[1], 36) : NaN;
  return Number.isFinite(t) ? t : null;
}

/**
 * 저절로 채운 바로가기인지 — 예전 버전은 topSites 8개를 한 번에(같은 순간에) 만들었다.
 * 사람이 창으로 하나씩 넣으면 50ms 안에 두 개가 만들어질 수 없으므로, 50ms 안에 다른 바로가기와 함께 만들어진 것만 저절로 채운 것으로 본다
 */
const SEED_WINDOW_MS = 50;
function isAutoSeeded(s, list) {
  const t = createdAt(s);
  if (t == null) return false;
  return list.some((o) => o !== s && createdAt(o) != null && Math.abs(createdAt(o) - t) <= SEED_WINDOW_MS);
}

export async function getShortcuts() {
  const saved = await getValue(KEYS.SHORTCUTS, []);
  const list = Array.isArray(saved) ? saved : [];
  if (await getValue(KEYS.SHORTCUTS_SEED_CLEANED, false)) return list;
  // 처음 한 번: 예전 버전이 자주 방문한 사이트로 저절로 채운 바로가기를 지운다 (사용자 결정, 2026-12-11)
  const kept = list.filter((s) => !isAutoSeeded(s, list));
  if (kept.length !== list.length) await setValue(KEYS.SHORTCUTS, kept);
  await setValue(KEYS.SHORTCUTS_SEED_CLEANED, true);
  return kept;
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

/* ───────── 카테고리 (즐겨찾기 • 북마크의 바로가기 폴더, prd.md F10) ───────── */

export async function getCategories() {
  const list = await getValue(KEYS.SHORTCUT_CATEGORIES, []);
  return Array.isArray(list) ? list : [];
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

/**
 * 크롬에 저장된 아이콘이 없을 때 대신 쓰는 Google 아이콘 주소 (prd.md F16 — Google 앱 창만).
 * 주소의 경로까지 보고 문서 · 스프레드시트 · 프레젠테이션을 따로 준다.
 * 사이트 주소가 Google로 가므로 사용자가 넣은 바로가기 · 즐겨찾기에는 쓰지 않는다.
 */
export function remoteFaviconUrl(pageUrl, size = 64) {
  const u = new URL('https://t3.gstatic.com/faviconV2');
  u.searchParams.set('client', 'SOCIAL');
  u.searchParams.set('type', 'FAVICON');
  u.searchParams.set('fallback_opts', 'TYPE,SIZE,URL');
  u.searchParams.set('size', String(size));
  u.searchParams.set('url', pageUrl);
  return u.href;
}
