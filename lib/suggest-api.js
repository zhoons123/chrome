// 검색어 자동 완성 (Google 추천 검색어).
// 입력한 글자가 Google로 보내지므로, 검색창에 글자를 입력할 때만 호출한다.

const SUGGEST_URL = 'https://suggestqueries.google.com/complete/search';

/**
 * @param {string} text 입력한 검색어
 * @param {AbortSignal} [signal] 다음 글자를 입력하면 이전 요청을 취소하기 위한 신호
 * @returns {Promise<string[]>} 추천 검색어 (실패하면 빈 배열)
 */
export async function getSuggestions(text, signal) {
  const q = String(text || '').trim();
  if (!q) return [];
  const url = new URL(SUGGEST_URL);
  url.search = new URLSearchParams({ client: 'chrome', hl: 'ko', ie: 'UTF-8', oe: 'UTF-8', q }).toString();
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = await res.json(); // [검색어, [추천1, 추천2, ...], ...]
    return Array.isArray(data?.[1]) ? data[1].filter((s) => typeof s === 'string') : [];
  } catch {
    return []; // 취소됐거나 네트워크 오류 — 자동 완성 없이 진행
  }
}
