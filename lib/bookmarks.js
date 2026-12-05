// 별궤도 서고(prd.md F10)에 쓸 즐겨찾기 목록. chrome.bookmarks는 읽기만 한다.

import { getShortcuts, titleFromUrl } from './shortcuts.js';
import { PATCH_SITE_URL } from './patch-api.js';

export const MAX_GALLERY_ITEMS = 80; // 고리 3개에 카드가 읽힐 만한 크기로 들어가는 수

/** 즐겨찾기가 하나도 없을 때(새 크롬 프로필 — 심사위원 PC 등) 바로가기와 함께 보여 줄 샘플 */
const SAMPLE_SITES = [
  ['로스트아크 공식', 'https://lostark.game.onstove.com/', '로스트아크'],
  ['로스트아크 인벤', 'https://lostark.inven.co.kr/', '로스트아크'],
  ['로아와', 'https://loawa.com/', '로스트아크'],
  ['로스트아크 오픈 API', 'https://developer-lostark.game.onstove.com/', '로스트아크'],
  ['로아 밸패 사이트', PATCH_SITE_URL, '로스트아크'],
  ['YouTube', 'https://www.youtube.com/', '자주 가는 곳'],
  ['NAVER', 'https://www.naver.com/', '자주 가는 곳'],
  ['나무위키', 'https://namu.wiki/', '자주 가는 곳'],
  ['Google', 'https://www.google.com/', '자주 가는 곳'],
];

const isWebUrl = (url) => /^https?:\/\//i.test(url || '');

/**
 * 즐겨찾기 전체를 평평한 목록으로: [{ id, title, url, folder }]
 * folder는 바로 위 폴더 이름 ("북마크바" 등). 맨 위 이름 없는 뿌리는 건너뛴다.
 */
export async function getBookmarks() {
  const tree = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (node, folder) => {
    if (node.url) {
      if (isWebUrl(node.url)) {
        out.push({ id: node.id, title: node.title || titleFromUrl(node.url), url: node.url, folder });
      }
      return;
    }
    for (const child of node.children || []) walk(child, node.title || folder);
  };
  walk(tree[0], '');
  return out;
}

/**
 * 갤러리에 보여 줄 목록. 즐겨찾기가 없으면 바로가기 + 샘플 사이트로 채우고 sample: true
 * @returns {Promise<{ items: Array, sample: boolean, total: number }>}
 */
export async function getGalleryItems() {
  const bookmarks = await getBookmarks();
  if (bookmarks.length) {
    return { items: bookmarks.slice(0, MAX_GALLERY_ITEMS), sample: false, total: bookmarks.length };
  }
  const shortcuts = (await getShortcuts()).map((s) => ({ id: `sc-${s.id}`, title: s.title, url: s.url, folder: '바로가기' }));
  const seen = new Set(shortcuts.map((s) => new URL(s.url).hostname));
  const samples = SAMPLE_SITES
    .filter(([, url]) => !seen.has(new URL(url).hostname))
    .map(([title, url, folder], i) => ({ id: `sample-${i}`, title, url, folder }));
  const items = [...shortcuts, ...samples];
  return { items, sample: true, total: items.length };
}

/** 즐겨찾기가 바뀌면(추가·삭제·이름 변경·이동) 알려 준다 */
export function onBookmarksChanged(callback) {
  for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved']) {
    chrome.bookmarks[ev].addListener(callback);
  }
}
