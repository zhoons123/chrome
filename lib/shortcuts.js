// 새 탭 바로가기 목록 (사용자가 추가·수정·삭제).
// 크롬 기본 새 탭의 "내 바로가기"는 확장 프로그램이 읽을 수 없어서, 처음 한 번만
// 자주 방문한 사이트(chrome.topSites)로 채워 두고 그 뒤로는 사용자가 직접 관리한다.

import { KEYS, getValue, setValue } from './storage.js';

export const MAX_SHORTCUTS = 10;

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

/** 추가(id 없음) 또는 수정(id 있음) */
export async function saveShortcut({ id, title, url }) {
  const list = await getShortcuts();
  const item = { id: id || newId(), title: title.trim() || titleFromUrl(url), url };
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

/** 크롬이 저장해 둔 사이트 아이콘 (manifest의 "favicon" 권한 필요) */
export function faviconUrl(pageUrl, size = 64) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', String(size));
  return u.href;
}
