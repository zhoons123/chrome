// 거래소 시세 (prd.md F11): 관심 품목 저장 · 시세 캐시 · 목표가 확인.
// 새 탭(newtab/market-view.js)과 서비스 워커(background.js)가 함께 쓴다. API 호출은 lib/loa-api.js만.

import { KEYS, getValue, setValue, getCache, setCache, getApiKey } from './storage.js';
import { getMarketCategories, searchMarketItems, getMarketStats, LoaApiError, ERROR_MESSAGES } from './loa-api.js';
import { kstDateKey } from './time.js';

export const MAX_WATCH = 10;
const MINUTE = 60 * 1000;
export const MARKET_TTL = 30 * MINUTE;            // 시세는 30분마다 (서비스 워커 알람과 같은 간격)
const OPTIONS_TTL = 24 * 60 * MINUTE;             // 분류 목록은 거의 바뀌지 않아 하루

/* ───────── 관심 품목 ───────── */
export async function getWatchList() {
  return getValue(KEYS.MARKET_WATCH, []);
}

async function saveWatchList(list) {
  await setValue(KEYS.MARKET_WATCH, list);
  return list;
}

/** 검색 결과에서 고른 품목을 저장할 모양으로 (시세 숫자는 캐시에 따로 둔다) */
export function toWatchItem(found) {
  return {
    id: found.id,
    name: found.name,
    grade: found.grade,
    bundleCount: found.bundleCount,
    categoryCode: found.categoryCode ?? null,
    target: null,          // { price, dir: 'below' | 'above' }
    notifiedFor: null,     // 알림을 보낸 목표 (targetKey) — 같은 목표로 두 번 알리지 않게
  };
}

/** 품목 하나를 추가 (같은 품목은 한 번만, 최대 10개). 추가한 품목의 시세를 바로 받는다 */
export async function addWatchItem(found) {
  const list = await getWatchList();
  if (list.some((w) => w.id === found.id)) return list;
  if (list.length >= MAX_WATCH) throw new Error(`관심 품목은 ${MAX_WATCH}개까지예요.`);
  const item = toWatchItem(found);
  await saveWatchList([...list, item]);
  await refreshQuotes([item], { seed: { [item.id]: found } }).catch(() => {});
  return getWatchList();
}

export async function removeWatchItem(id) {
  const list = (await getWatchList()).filter((w) => w.id !== id);
  await saveWatchList(list);
  // 지운 품목의 시세도 캐시에서 뺀다
  const cache = await getCache(KEYS.CACHE_MARKET);
  if (cache?.data?.[id]) {
    const data = { ...cache.data };
    delete data[id];
    await setValue(KEYS.CACHE_MARKET, { ...cache, data });
  }
  return list;
}

/** 목표가 바꾸기 — 목표가 바뀌면 다시 알릴 수 있게 notifiedFor를 비운다 */
export async function setWatchTarget(id, target) {
  const list = (await getWatchList()).map((w) => (w.id === id ? { ...w, target, notifiedFor: null } : w));
  return saveWatchList(list);
}

/* ───────── 목표가 ───────── */
export const targetKey = (target) => (target ? `${target.dir}|${target.price}` : null);

/** 지금 가격이 목표에 닿았는지 (이하로 내려가면 / 이상으로 오르면) */
export function isReached(target, price) {
  if (!target || price == null) return false;
  return target.dir === 'above' ? price >= target.price : price <= target.price;
}

/** 전날 평균가 대비 변동률(%) — 둘 중 하나라도 없으면 null */
export function changeRate(quote) {
  const now = quote?.currentMinPrice;
  const yday = quote?.yDayAvgPrice;
  if (now == null || !yday) return null;
  return ((now - yday) / yday) * 100;
}

/* ───────── 시세 ───────── */
export async function getCachedMarket() {
  return getCache(KEYS.CACHE_MARKET);
}

/** 품목 하나의 시세: 현재 최저가(검색 응답) + 날짜별 평균가(하루에 한 번만 받음) */
async function fetchQuote(item, prev, apiKey, seed) {
  let found = seed;
  if (!found) {
    const results = await searchMarketItems({ name: item.name, categoryCode: item.categoryCode }, apiKey);
    found = results.find((r) => r.id === item.id);
  }
  const today = kstDateKey();
  const stats = prev?.statsDay === today ? prev.stats : await getMarketStats(item.id, apiKey);
  return {
    currentMinPrice: found?.currentMinPrice ?? prev?.currentMinPrice ?? null,
    yDayAvgPrice: found?.yDayAvgPrice ?? prev?.yDayAvgPrice ?? null,
    recentPrice: found?.recentPrice ?? prev?.recentPrice ?? null,
    stats,
    statsDay: today,
  };
}

/**
 * 품목들의 시세를 순서대로 하나씩 받아 캐시에 합친다 (1분 100회 제한, agents.md 6장).
 * 일부만 실패하면 받은 것만 저장하고, 모두 실패하면 첫 오류를 던진다.
 */
async function refreshQuotes(items, { seed = {} } = {}) {
  const apiKey = await getApiKeyOrThrow();
  const cache = (await getCache(KEYS.CACHE_MARKET)) || { data: {} };
  const data = { ...(cache.data || {}) };
  let firstError = null;
  let ok = 0;
  for (const item of items) {
    try {
      data[item.id] = await fetchQuote(item, data[item.id], apiKey, seed[item.id]);
      ok += 1;
    } catch (err) {
      firstError ??= err;
      // 키 오류 · 호출 제한이면 나머지도 실패하므로 바로 멈춘다
      if (['NO_KEY', 'UNAUTHORIZED', 'RATE_LIMIT', 'MAINTENANCE', 'NETWORK'].includes(err.code)) break;
    }
  }
  if (!ok && firstError) throw firstError;
  return setCache(KEYS.CACHE_MARKET, data);
}

async function getApiKeyOrThrow() {
  const key = await getApiKey();
  if (!key) throw new LoaApiError('NO_KEY', ERROR_MESSAGES.NO_KEY);
  return key;
}

/** 관심 품목 전체 시세 — maxAge(기본 30분) 안이면 저장된 값 그대로 */
export async function refreshMarket({ force = false, maxAge = MARKET_TTL } = {}) {
  const list = await getWatchList();
  const cache = await getCache(KEYS.CACHE_MARKET);
  if (!list.length) return cache;
  const missing = list.some((w) => !cache?.data?.[w.id]);
  if (!force && !missing && cache && Date.now() - cache.savedAt < maxAge) return cache;
  return refreshQuotes(list);
}

/** 거래소 큰 분류 — 하루 동안 저장해 두고 쓴다 */
export async function loadMarketCategories() {
  const cache = await getCache(KEYS.CACHE_MARKET_OPTIONS);
  if (cache?.data?.length && Date.now() - cache.savedAt < OPTIONS_TTL) return cache.data;
  const data = await getMarketCategories();
  await setCache(KEYS.CACHE_MARKET_OPTIONS, data);
  return data;
}

/**
 * 목표에 새로 닿은 품목을 골라 알림 보낸 것으로 표시하고 돌려준다 (서비스 워커가 알림을 띄움).
 * 같은 목표로는 한 번만 — 목표가를 바꾸면 setWatchTarget이 표시를 지워 다시 알린다.
 */
export async function takeReachedTargets() {
  const list = await getWatchList();
  const quotes = (await getCache(KEYS.CACHE_MARKET))?.data || {};
  const reached = [];
  const next = list.map((w) => {
    const price = quotes[w.id]?.currentMinPrice;
    const key = targetKey(w.target);
    if (!key || w.notifiedFor === key || !isReached(w.target, price)) return w;
    reached.push({ ...w, price });
    return { ...w, notifiedFor: key };
  });
  if (reached.length) await saveWatchList(next);
  return reached;
}

/** 새 탭에서 쓰는 실제 저장소 — 체험 모드에서는 lib/demo.js의 같은 모양 저장소로 바뀐다 */
export const MARKET_STORE = Object.freeze({
  demo: false,
  list: getWatchList,
  add: addWatchItem,
  remove: removeWatchItem,
  setTarget: setWatchTarget,
  cached: getCachedMarket,
  refresh: refreshMarket,
  search: (query) => searchMarketItems(query),
  categories: loadMarketCategories,
});
