// 새 탭 검색창에서 검색한 기록. 이 PC의 chrome.storage.local에만 저장한다.

import { KEYS, getValue, setValue } from './storage.js';

const MAX_HISTORY = 50;

export async function getHistory() {
  return getValue(KEYS.SEARCH_HISTORY, []);
}

/** 맨 앞에 추가 (같은 검색어는 앞으로 옮김) */
export async function addHistory(text) {
  const q = String(text || '').trim();
  if (!q) return;
  const list = (await getHistory()).filter((h) => h !== q);
  list.unshift(q);
  await setValue(KEYS.SEARCH_HISTORY, list.slice(0, MAX_HISTORY));
}

export async function removeHistory(text) {
  const list = (await getHistory()).filter((h) => h !== text);
  await setValue(KEYS.SEARCH_HISTORY, list);
  return list;
}
