// 거래소 시세 (prd.md F11): 관심 품목 저장 · 시세 캐시 · 목표가 확인.
// 새 탭(newtab/market-view.js)과 서비스 워커(background.js)가 함께 쓴다. API 호출은 lib/loa-api.js만.

import { KEYS, getValue, setValue, getCache, setCache, getApiKey } from './storage.js';
import { getMarketCategories, searchMarketItems, getMarketStats, LoaApiError, ERROR_MESSAGES, MARKET_PAGE_SIZE } from './loa-api.js';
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

/** 그래프에 쓸 날짜별 평균가 — 0원(거래 없음 · 기록 없음)인 날은 뺀다 (0을 거르기 전에 저장된 캐시도 바로 맞게) */
export const chartStats = (quote) => (quote?.stats || []).filter((s) => s.avgPrice > 0);

/* ───────── 숫자 글자 (패널 · 상세 모달 공통) ───────── */
/** 골드 가격: 100 미만이면 소수 한 자리까지 (재료 1개 값이 0.5골드처럼 작을 수 있어서) */
export function formatGold(n) {
  if (n == null) return '-';
  const digits = Math.abs(n) < 100 && !Number.isInteger(n) ? 1 : 0;
  return n.toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** 변동률 → 표시 글자와 색 클래스 (up 빨강 · down 파랑 · flat) */
export function rateLabel(rate) {
  if (rate == null) return { text: '—', cls: 'flat' };
  if (Math.abs(rate) < 0.05) return { text: '0.0%', cls: 'flat' };
  return rate > 0 ? { text: `▲ ${rate.toFixed(1)}%`, cls: 'up' } : { text: `▼ ${Math.abs(rate).toFixed(1)}%`, cls: 'down' };
}

/* ───────── 시세 ───────── */
export async function getCachedMarket() {
  return getCache(KEYS.CACHE_MARKET);
}

/** 품목 하나의 시세: 현재 최저가(검색 응답) + 날짜별 평균가(하루에 한 번만 받음) */
async function fetchQuote(item, prev, apiKey, seed, { forceStats = false } = {}) {
  let found = seed;
  if (!found) {
    const results = await searchMarketItems({ name: item.name, categoryCode: item.categoryCode }, apiKey);
    found = results.find((r) => r.id === item.id);
  }
  const today = kstDateKey();
  // 오늘 받은 기록이라도 0원 날이 섞여 있으면(0을 거르기 전 캐시) 한 번 다시 받는다
  const reuse = !forceStats && prev?.statsDay === today && (prev.stats || []).every((s) => s.avgPrice > 0);
  const stats = reuse ? prev.stats : await getMarketStats(item.id, apiKey);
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

/**
 * 품목 하나만 지금 다시 받는다 — 상세 모달의 새로고침 버튼 (사용자 결정, 2026-12-07).
 * 현재 최저가(이름 검색)와 날짜별 평균가를 모두 새로 받는다 (오늘 받은 기록이 있어도). API 2회 남짓.
 * save면(등록한 품목) 시세 캐시에 넣고, 아니면(미리 보기) 저장하지 않고 돌려준다.
 */
export async function refreshMarketItem(item, { save = true, prev = null } = {}) {
  const apiKey = await getApiKeyOrThrow();
  const cache = (await getCache(KEYS.CACHE_MARKET)) || { data: {} };
  const quote = await fetchQuote(item, cache.data?.[item.id] ?? prev, apiKey, null, { forceStats: true });
  if (!save) return quote;
  // 받는 동안 다른 품목 시세가 바뀌었을 수 있어 최신 캐시에 이 품목만 넣는다
  const latest = (await getCache(KEYS.CACHE_MARKET)) || { data: {} };
  await setCache(KEYS.CACHE_MARKET, { ...(latest.data || {}), [item.id]: quote });
  return quote;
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

/* ───────── "+ 품목" 검색: 전체 분류 · 띄어쓰기 무시 (prd.md F11) ───────── */
/** 띄어쓰기를 모두 뺀 이름 — "운명의파괴석"과 "운명의 파괴석"을 같은 이름으로 본다 */
export const squashName = (s) => String(s ?? '').replace(/\s+/g, '');

const SEARCH_CALL_BUDGET = 40; // 검색 한 번에 부르는 최대 횟수 (1분 100회 제한의 절반 아래)
const PREFIX_PAGES = 3;        // 앞 두 글자로 넓게 찾을 때 볼 페이지 수
let categoryOptional = null;   // 분류 없이도 검색이 되는지 — 처음 한 번 시험해 보고 기억

/**
 * 서버에 보낼 검색어 후보 (앞에서부터 시도, 맞는 품목이 나오면 멈춤):
 * 입력 그대로 → 가장 긴 낱말 → 띄어쓰기를 뺀 앞 두 글자.
 * 서버 검색은 띄어쓰기를 그대로 비교할 수 있어서, 넓게 받은 뒤 띄어쓰기를 빼고 다시 거른다.
 */
function searchTerms(name) {
  const plain = String(name).trim().replace(/\s+/g, ' ');
  const longest = plain.split(' ').sort((a, b) => b.length - a.length)[0];
  return [...new Set([plain, longest, squashName(name).slice(0, 2)])]
    .filter(Boolean)
    .map((term, i, all) => ({ term, pages: i === all.length - 1 && all.length > 1 ? PREFIX_PAGES : 1 }));
}

/**
 * 이름으로 품목 찾기. 분류를 고르지 않으면(전체 분류) 모든 큰 분류에서 찾는다 —
 * 분류 없이 검색이 되면 한 번에, 거절되면(HTTP 400 등) 분류마다 순서대로.
 * 결과마다 찾은 분류(categoryCode · categoryName)를 붙여, 시세 갱신도 같은 분류로 한다.
 */
export async function searchMarketByName({ name, categoryCode }) {
  const key = squashName(name);
  if (!key) return [];
  const apiKey = await getApiKeyOrThrow();
  const categories = await loadMarketCategories().catch(() => []);
  const nameOf = new Map(categories.map((c) => [c.code, c.name]));
  let budget = SEARCH_CALL_BUDGET;

  /** 한 분류(또는 분류 없음)에서 pages 페이지까지 */
  const fetchPages = async (term, code, pages) => {
    const out = [];
    for (let page = 1; page <= pages && budget > 0; page += 1) {
      budget -= 1;
      const items = await searchMarketItems({ name: term, categoryCode: code, pageNo: page }, apiKey);
      out.push(...items);
      if (items.length < MARKET_PAGE_SIZE) break;
    }
    return out;
  };

  /** 전체 분류: 분류 없이 한 번 → 안 되면 큰 분류마다 */
  const fetchAll = async (term, pages) => {
    if (categoryOptional !== false) {
      try {
        const items = await fetchPages(term, null, pages);
        categoryOptional = true;
        return items;
      } catch (err) {
        if (err.code !== 'HTTP') throw err;
        categoryOptional = false;
      }
    }
    const out = [];
    for (const c of categories) {
      if (budget <= 0) break;
      try {
        out.push(...(await fetchPages(term, c.code, pages)));
      } catch (err) {
        if (err.code !== 'HTTP') throw err; // 키 오류 · 호출 제한은 그대로 알린다
      }
    }
    return out;
  };

  const found = new Map();
  for (const { term, pages } of searchTerms(name)) {
    const items = categoryCode ? await fetchPages(term, Number(categoryCode), pages) : await fetchAll(term, pages);
    for (const it of items) if (!found.has(it.id)) found.set(it.id, it);
    const hits = [...found.values()].filter((it) => squashName(it.name).includes(key));
    if (hits.length) return sortHits(hits, key).map((it) => ({ ...it, categoryName: nameOf.get(it.categoryCode) || '' }));
    if (budget <= 0) break;
  }
  return [];
}

/** 이름이 똑같은 것(띄어쓰기 무시) → 짧은 이름 순 */
export function sortHits(items, key) {
  return [...items].sort((a, b) =>
    (squashName(b.name) === key) - (squashName(a.name) === key) || a.name.length - b.name.length);
}

/** 새 탭에서 쓰는 실제 저장소 — 체험 모드에서는 lib/demo.js의 같은 모양 저장소로 바뀐다 */
/**
 * 등록하지 않은 품목을 상세 모달에서 미리 보기 — 검색 결과의 현재 최저가 + 날짜별 평균가(API 1회).
 * 저장하지 않는다 (별을 눌러 등록하면 그때 관심 품목 · 시세 캐시에 들어감)
 */
export async function previewQuote(found) {
  const stats = await getMarketStats(found.id, await getApiKey());
  return {
    currentMinPrice: found.currentMinPrice ?? null,
    yDayAvgPrice: found.yDayAvgPrice ?? null,
    recentPrice: found.recentPrice ?? null,
    stats,
    statsDay: kstDateKey(),
  };
}

export const MARKET_STORE = Object.freeze({
  demo: false,
  list: getWatchList,
  add: addWatchItem,
  remove: removeWatchItem,
  setTarget: setWatchTarget,
  cached: getCachedMarket,
  refresh: refreshMarket,
  refreshItem: refreshMarketItem,
  search: searchMarketByName,
  categories: loadMarketCategories,
  preview: previewQuote,
});
