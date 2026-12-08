// 즐겨찾기 • 북마크(prd.md F10)에 쓸 카드 목록 = 바로가기 + 즐겨찾기. chrome.bookmarks는 읽기 + 카드 한 장씩 삭제만 한다.

import { getShortcuts, getCategories, titleFromUrl, DEFAULT_CATEGORY } from './shortcuts.js';
import { PATCH_SITE_URL } from './patch-api.js';

export const MAX_GALLERY_ITEMS = 120; // 구체 안쪽에 카드가 읽힐 만한 크기로 들어가는 수

export const SHORTCUT_FOLDER = DEFAULT_CATEGORY;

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
        // bookmark = 크롬 즐겨찾기 노드 아이디 — 카드의 삭제 버튼이 쓴다 (샘플 · 바로가기 카드에는 없음)
        out.push({ id: node.id, title: node.title || titleFromUrl(node.url), url: node.url, folder, bookmark: node.id });
      }
      return;
    }
    for (const child of node.children || []) walk(child, node.title || folder);
  };
  walk(tree[0], '');
  return out;
}

/** 주소 비교용: 끝의 / 와 대소문자 차이는 같은 주소로 본다 */
const sameUrlKey = (url) => url.replace(/\/+$/, '').toLowerCase();

/**
 * 갤러리에 보여 줄 목록 = 바로가기(앞) + 즐겨찾기. 같은 주소는 한 번만(바로가기 우선).
 * 바로가기 카드에는 shortcut(원래 바로가기)이 붙어 있어 ⋯ 버튼으로 수정·삭제할 수 있다.
 * 즐겨찾기가 없으면 샘플 사이트를 더하고 sample: true
 * categories: 내가 만든 카테고리 (비어 있어도 폴더 버튼은 보여 준다)
 * @returns {Promise<{ items: Array, sample: boolean, total: number, categories: string[] }>}
 */
export async function getGalleryItems() {
  const shortcuts = (await getShortcuts()).map((s) => ({
    // 카테고리를 고른 바로가기는 그 카테고리 폴더로
    id: `sc-${s.id}`, title: s.title, url: s.url, folder: s.category || SHORTCUT_FOLDER, shortcut: s,
  }));
  const bookmarks = await getBookmarks();
  const seen = new Set(shortcuts.map((s) => sameUrlKey(s.url)));
  const rest = bookmarks.filter((b) => !seen.has(sameUrlKey(b.url)));
  let sample = false;
  if (!bookmarks.length) {
    sample = true;
    const hosts = new Set(shortcuts.map((s) => new URL(s.url).hostname));
    rest.push(...SAMPLE_SITES
      .filter(([, url]) => !hosts.has(new URL(url).hostname))
      .map(([title, url, folder], i) => ({ id: `sample-${i}`, title, url, folder })));
  }
  const all = [...shortcuts, ...rest];
  return { items: all.slice(0, MAX_GALLERY_ITEMS), sample, total: all.length, categories: await getCategories() };
}

/**
 * 즐겨찾기 한 개를 지운다 (prd.md F10 "즐겨찾기 삭제" — 확인 창을 거친 뒤에만 부른다).
 * remove()는 주소가 있는 즐겨찾기만 지우고 폴더는 거절하므로 폴더를 통째로 지울 일은 없다.
 */
export async function removeBookmark(id) {
  await chrome.bookmarks.remove(String(id));
}

/** 즐겨찾기가 바뀌면(추가·삭제·이름 변경·이동) 알려 준다 */
export function onBookmarksChanged(callback) {
  for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved']) {
    chrome.bookmarks[ev].addListener(callback);
  }
}
