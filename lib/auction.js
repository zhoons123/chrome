// 경매장 검색 (prd.md F17): 관심 조건 저장 · 가장 싼 즉시 구매가 캐시(30분) · 목표가 확인.
// 새 탭(newtab/auction-view.js · auction-modal.js)과 서비스 워커(background.js)가 함께 쓴다. API 호출은 lib/loa-api.js만.
// 경매장 API는 지금 매물만 주므로 매물 목록 자체는 저장하지 않는다 (모달을 열 때 받음).

import { KEYS, getValue, setValue, getCache, setCache, getApiKey } from './storage.js';
import { getAuctionOptions, searchAuctionItems, LoaApiError, ERROR_MESSAGES } from './loa-api.js';
import { squashName } from './market.js';

export const MAX_AUCTION_WATCH = 10;
export const MAX_ETC_ROWS = 3; // 상세 옵션은 3줄까지
const MINUTE = 60 * 1000;
export const AUCTION_TTL = 30 * MINUTE;
const OPTIONS_TTL = 24 * 60 * MINUTE;

/** 정렬 — 값은 API의 Sort, 방향은 낮은 값이 좋은 것만 오름차순 */
export const AUCTION_SORTS = Object.freeze([
  { id: 'BUY_PRICE', label: '즉시 구매가 낮은 순', condition: 'ASC' },
  { id: 'EXPIREDATE', label: '마감 임박 순', condition: 'ASC' },
  { id: 'ITEM_QUALITY', label: '품질 높은 순', condition: 'DESC' },
  { id: 'ITEM_GRADE', label: '등급 높은 순', condition: 'DESC' },
]);

/** 빈 값을 뺀 검색 조건 — 저장 · 같은 조건 비교에 쓴다 (정렬은 화면 상태라 빼 둔다) */
export function cleanQuery(q = {}) {
  const out = {};
  if (q.categoryCode) out.categoryCode = Number(q.categoryCode);
  if (q.itemName?.trim()) out.itemName = q.itemName.trim();
  if (q.grade) out.grade = q.grade;
  if (q.tier) out.tier = Number(q.tier);
  if (q.quality != null && q.quality !== '') out.quality = Number(q.quality);
  if (q.className) out.className = q.className;
  const etc = (q.etc || [])
    .filter((e) => e.first != null && e.first !== '')
    .map((e) => ({
      first: Number(e.first),
      second: e.second == null || e.second === '' ? null : Number(e.second),
      min: e.min == null || e.min === '' ? null : Number(e.min),
      max: e.max == null || e.max === '' ? null : Number(e.max),
    }));
  if (etc.length) out.etc = etc;
  return out;
}
export const queryKey = (q) => JSON.stringify(cleanQuery(q));
export const isEmptyQuery = (q) => queryKey(q) === '{}';

/** 조건을 사람이 읽는 짧은 이름으로 — 예: "보석 · 10레벨 겁화 · 바드 · 품질 90+" */
export function queryLabel(q, options) {
  const c = cleanQuery(q);
  const cats = (options?.categories || []).flatMap((x) => [x, ...x.subs]);
  const parts = [
    c.categoryCode && (cats.find((x) => x.code === c.categoryCode)?.name || String(c.categoryCode)),
    c.itemName, c.grade, c.tier && `${c.tier}티어`, c.quality != null && `품질 ${c.quality}+`, c.className,
    ...(c.etc || []).map((e) => etcLabel(e, options)),
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '전체 매물';
}

/** 상세 옵션 한 줄 → "치명 1.55%~" 같은 글자 */
export function etcLabel(e, options) {
  const group = options?.etc?.find((x) => x.value === e.first);
  const sub = group?.subs.find((x) => x.value === e.second);
  const show = (v) => sub?.values.find((x) => x.value === v)?.display ?? String(v);
  const range = e.min != null || e.max != null ? ` ${e.min != null ? show(e.min) : ''}~${e.max != null ? show(e.max) : ''}` : '';
  return `${sub?.text || group?.text || '옵션'}${range}`;
}

/* ───────── 관심 조건 ───────── */
export async function getAuctionWatch() {
  return getValue(KEYS.AUCTION_WATCH, []);
}
async function saveWatch(list) {
  await setValue(KEYS.AUCTION_WATCH, list);
  return list;
}
const newId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** 조건 저장 (같은 조건은 한 번만, 최대 10개) — 저장한 조건 id를 돌려주고 가장 싼 즉시 구매가를 바로 받는다 */
export async function addAuctionWatch({ query, label, target = null }) {
  const list = await getAuctionWatch();
  const key = queryKey(query);
  const same = list.find((w) => queryKey(w.query) === key);
  if (same) return same.id;
  if (list.length >= MAX_AUCTION_WATCH) throw new Error(`관심 조건은 ${MAX_AUCTION_WATCH}개까지예요.`);
  const item = { id: newId(), label, query: cleanQuery(query), target, notifiedFor: null };
  await saveWatch([...list, item]);
  await refreshLowest([item]).catch(() => {});
  return item.id;
}

export async function removeAuctionWatch(id) {
  await saveWatch((await getAuctionWatch()).filter((w) => w.id !== id));
  const cache = await getCache(KEYS.CACHE_AUCTION);
  if (cache?.data?.[id]) {
    const data = { ...cache.data };
    delete data[id];
    await setValue(KEYS.CACHE_AUCTION, { ...cache, data });
  }
}

/** 목표가(즉시 구매가 이하) 바꾸기 — 바뀌면 다시 알릴 수 있게 notifiedFor를 비운다 */
export async function setAuctionTarget(id, target) {
  await saveWatch((await getAuctionWatch()).map((w) => (w.id === id ? { ...w, target, notifiedFor: null } : w)));
}

export const auctionTargetKey = (target) => (target ? String(target.price) : null);
export const isAuctionReached = (target, lowest) => Boolean(target) && lowest != null && lowest <= target.price;

/* ───────── 가장 싼 즉시 구매가 ───────── */
async function getApiKeyOrThrow() {
  const key = await getApiKey();
  if (!key) throw new LoaApiError('NO_KEY', ERROR_MESSAGES.NO_KEY);
  return key;
}

/** 조건 하나: 즉시 구매가 낮은 순 첫 페이지에서 즉시 구매가가 있는 매물 중 가장 싼 값 (API 1회) */
async function fetchLowest(query, apiKey, knownSpelling) {
  // 전에 알아낸 띄어쓰기를 이어 쓴다 — 서비스 워커는 자주 꺼져서 메모리 기억만으로는 30분마다 다시 찾게 된다
  if (knownSpelling) spellings.set(spellingKey(query), knownSpelling);
  const res = await searchByName({ ...query, sort: 'BUY_PRICE', sortCondition: 'ASC' }, 1, apiKey);
  const prices = res.items.map((it) => it.buyPrice).filter((n) => n != null && n > 0);
  return { lowest: prices.length ? Math.min(...prices) : null, total: res.total, spelling: spellings.get(spellingKey(query)) || null };
}

/** 조건들을 순서대로 하나씩 받아 캐시에 합친다 (1분 100회 제한) — 모두 실패하면 첫 오류를 던진다 */
async function refreshLowest(items) {
  const apiKey = await getApiKeyOrThrow();
  const data = { ...((await getCache(KEYS.CACHE_AUCTION))?.data || {}) };
  let firstError = null;
  let ok = 0;
  for (const w of items) {
    try {
      data[w.id] = await fetchLowest(w.query, apiKey, data[w.id]?.spelling);
      ok += 1;
    } catch (err) {
      firstError ??= err;
      if (['NO_KEY', 'UNAUTHORIZED', 'RATE_LIMIT', 'MAINTENANCE', 'NETWORK'].includes(err.code)) break;
    }
  }
  if (!ok && firstError) throw firstError;
  // 받는 동안 다른 탭이 바꿨을 수 있어 최신 캐시에 받은 것만 넣는다
  const latest = (await getCache(KEYS.CACHE_AUCTION))?.data || {};
  const merged = { ...latest };
  for (const w of items) if (data[w.id]) merged[w.id] = data[w.id];
  return setCache(KEYS.CACHE_AUCTION, merged);
}

export async function getCachedAuction() {
  return getCache(KEYS.CACHE_AUCTION);
}

/** 관심 조건 전체 — maxAge(기본 30분) 안이면 저장된 값 그대로 */
export async function refreshAuction({ force = false, maxAge = AUCTION_TTL } = {}) {
  const list = await getAuctionWatch();
  const cache = await getCache(KEYS.CACHE_AUCTION);
  if (!list.length) return cache;
  const missing = list.some((w) => !cache?.data?.[w.id]);
  if (!force && !missing && cache && Date.now() - cache.savedAt < maxAge) return cache;
  return refreshLowest(list);
}

/** 검색 조건 코드 — 하루 동안 저장해 두고 쓴다 */
export async function loadAuctionOptions() {
  const cache = await getCache(KEYS.CACHE_AUCTION_OPTIONS);
  if (cache?.data?.categories?.length && Date.now() - cache.savedAt < OPTIONS_TTL) return cache.data;
  const data = await getAuctionOptions(await getApiKeyOrThrow());
  await setCache(KEYS.CACHE_AUCTION_OPTIONS, data);
  return data;
}

/** 모달의 매물 검색 — 저장하지 않는다 */
export async function searchAuction(query, pageNo = 1) {
  return searchByName(query, pageNo, await getApiKeyOrThrow());
}

/* ───────── 품목 이름 띄어쓰기 무시 (사용자 결정, 2026-12-13) ─────────
 * 서버는 품목 이름을 띄어쓰기까지 그대로 비교한다. 매물은 수천 개라 넓게 받아 거르면 매물 수 · 페이지 · 정렬이 틀어지므로,
 * 결과가 없을 때만 서버에 있는 띄어쓰기("10레벨겁화의보석" → "10레벨 겁화의 보석")를 알아내 그 이름으로 다시 찾는다.
 */
const SPELLING_CALLS = 30; // 이름 하나를 알아내는 데 쓰는 호출 한도 (1분 100회 제한)
const spellings = new Map(); // 분류|띄어쓰기 뺀 이름 → 서버의 띄어쓰기 (못 찾았으면 null — 이 화면에서는 다시 찾지 않음)
const spellingKey = (q) => `${q.categoryCode || 0}|${squashName(q.itemName)}`;

async function searchByName(query, pageNo, apiKey) {
  if (!squashName(query.itemName)) return searchAny(query, pageNo, apiKey);
  const key = spellingKey(query);
  const known = spellings.get(key);
  const res = await searchAny(known ? { ...query, itemName: known } : query, pageNo, apiKey);
  if (res.total > 0 || spellings.has(key)) return res;
  const spelling = await findSpelling(query, apiKey);
  spellings.set(key, spelling);
  if (!spelling || spelling === query.itemName.trim()) return res; // 이름은 맞는데 다른 조건에 맞는 매물이 없음
  return searchAny({ ...query, itemName: spelling }, pageNo, apiKey);
}

/** 등급 · 품질 같은 다른 조건은 빼고 이름만으로 확인한다 — 매물이 없는 것과 띄어쓰기가 다른 것을 구분하려고 */
async function findSpelling(query, apiKey) {
  const name = squashName(query.itemName);
  const loose = new RegExp([...name].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'));
  let calls = 0;

  /** 이 글자가 들어간 매물이 있는 분류들 · 받은 이름 중 찾는 이름과 같은 것 */
  const probe = async (text, codes) => {
    const hit = [];
    for (const code of codes) {
      if (calls >= SPELLING_CALLS) return { hit: [], found: null };
      calls += 1;
      try {
        const res = await searchAuctionItems({ categoryCode: code, itemName: text }, 1, apiKey);
        if (!res.total) continue;
        hit.push(code);
        const found = res.items.map((it) => it.name?.match(loose)?.[0]).find(Boolean);
        if (found) return { hit, found };
      } catch (err) {
        if (err.code !== 'HTTP') throw err; // 이 글자 · 분류만 거절되면 없는 것으로 본다
      }
    }
    return { hit, found: null };
  };

  /** head까지는 맞는 이름 — 뒤를 붙여 가다가 끊기는 자리에 띄어쓰기를 넣어 본다 */
  const walk = async (head, rest, codes) => {
    let lo = 0;
    let hi = rest.length;
    let alive = codes;
    while (lo < hi) {
      const mid = lo ? Math.ceil((lo + hi) / 2) : Math.min(2, hi); // 첫 낱말은 짧은 글자부터
      const { hit, found } = await probe(head + rest.slice(0, mid), alive);
      if (found) return found;
      if (hit.length) { lo = mid; alive = hit; } else hi = mid - 1;
    }
    if (lo === rest.length) return head + rest;
    // 가장 길게 맞은 자리부터, 안 되면 더 앞에서 띄어 본다
    for (let cut = lo; cut > 0 && calls < SPELLING_CALLS; cut -= 1) {
      const found = await walk(`${head}${rest.slice(0, cut)} `, rest.slice(cut), codes);
      if (found) return found;
    }
    return null;
  };

  const codes = query.categoryCode ? [query.categoryCode]
    : anyCategoryOk ? [null] : (await loadAuctionOptions()).categories.map((c) => c.code);
  const typed = await probe(query.itemName.trim(), codes);
  if (typed.hit.length) return query.itemName.trim();
  return walk('', name, codes);
}

/* ───────── 전체 분류 (사용자 결정, 2026-12-11) ─────────
 * 경매장 API는 분류 없는 검색을 HTTP 400으로 거절할 수 있다. 그래서 전체 분류면 분류 없이 한 번 해 보고,
 * 거절되면 큰 분류마다 같은 페이지를 받아 합친다 (분류 수만큼 호출 — 큰 분류는 몇 개뿐이라 1분 100회 안).
 * 합친 페이지는 고른 정렬로 다시 줄 세우고, 매물 수는 분류별 합, 페이지 수는 가장 많은 분류 기준.
 */
let anyCategoryOk = null; // 분류 없이 검색이 되는지 — 처음 한 번 시험해 보고 기억

const SORTERS = {
  BUY_PRICE: (a, b) => (a.buyPrice ?? Infinity) - (b.buyPrice ?? Infinity),
  BIDSTART_PRICE: (a, b) => (a.bidPrice ?? Infinity) - (b.bidPrice ?? Infinity),
  EXPIREDATE: (a, b) => (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity),
  ITEM_QUALITY: (a, b) => (b.quality ?? -1) - (a.quality ?? -1),
  ITEM_GRADE: (a, b) => gradeRank(b.grade) - gradeRank(a.grade),
};
const GRADE_ORDER = ['일반', '고급', '희귀', '영웅', '전설', '유물', '고대', '에스더'];
const gradeRank = (g) => GRADE_ORDER.indexOf(g);

async function searchAny(query, pageNo, apiKey) {
  if (query.categoryCode) return searchAuctionItems(query, pageNo, apiKey);
  if (anyCategoryOk !== false) {
    try {
      const res = await searchAuctionItems(query, pageNo, apiKey);
      anyCategoryOk = true;
      return res;
    } catch (err) {
      if (err.code !== 'HTTP') throw err; // 키 오류 · 호출 제한은 그대로
      anyCategoryOk = false;
    }
  }
  const { categories } = await loadAuctionOptions();
  let total = 0;
  let pages = 0;
  const items = [];
  for (const c of categories) {
    try {
      const res = await searchAuctionItems({ ...query, categoryCode: c.code }, pageNo, apiKey);
      total += res.total;
      pages = Math.max(pages, Math.ceil(res.total / 10));
      items.push(...res.items);
    } catch (err) {
      if (err.code !== 'HTTP') throw err; // 이 분류만 거절되면 건너뛴다
    }
  }
  const sorter = SORTERS[query.sort] || SORTERS.BUY_PRICE;
  const desc = query.sortCondition === 'DESC' && !['ITEM_QUALITY', 'ITEM_GRADE'].includes(query.sort);
  items.sort((a, b) => (desc ? -sorter(a, b) : sorter(a, b)));
  return { total, pageNo, items, pages, merged: true };
}

/** 목표가에 새로 닿은 조건을 알림 보낸 것으로 표시하고 돌려준다 (서비스 워커가 알림을 띄움) */
export async function takeReachedAuctionTargets() {
  const list = await getAuctionWatch();
  const data = (await getCache(KEYS.CACHE_AUCTION))?.data || {};
  const reached = [];
  const next = list.map((w) => {
    const lowest = data[w.id]?.lowest;
    const key = auctionTargetKey(w.target);
    if (!key || w.notifiedFor === key || !isAuctionReached(w.target, lowest)) return w;
    reached.push({ ...w, lowest });
    return { ...w, notifiedFor: key };
  });
  if (reached.length) await saveWatch(next);
  return reached;
}

/** 새 탭에서 쓰는 실제 저장소 — 체험 모드에서는 lib/demo.js의 같은 모양 저장소로 바뀐다 */
export const AUCTION_STORE = Object.freeze({
  demo: false,
  list: getAuctionWatch,
  add: addAuctionWatch,
  remove: removeAuctionWatch,
  setTarget: setAuctionTarget,
  cached: getCachedAuction,
  refresh: refreshAuction,
  options: loadAuctionOptions,
  search: searchAuction,
});
