// 캐시를 거쳐 데이터를 불러온다. 유효 시간 안이면 API를 다시 부르지 않는다. (agents.md 6장)

import { KEYS, getCache, setCache, setValue, getSettings } from './storage.js';
import { getRoster, getCalendar, getArmory, LoaApiError, ERROR_MESSAGES } from './loa-api.js';
import { getPatchSite } from './patch-api.js';
import { getWeather, getAirQuality, DEFAULT_LOCATION } from './weather-api.js';
import { getNextDailyReset } from './time.js';
import { withHourlyChaosGate } from './schedule.js';

const HOUR = 60 * 60 * 1000;
const ROSTER_TTL = 6 * HOUR;
const PATCH_TTL = 6 * HOUR;

/** 원정대 캐시가 지금 대표 캐릭터의 것인지, 유효 시간 안인지 */
function isRosterFresh(cache, mainCharacter) {
  return cache && cache.mainCharacter === mainCharacter && Date.now() - cache.savedAt < ROSTER_TTL;
}

export async function getCachedRoster() {
  return getCache(KEYS.CACHE_ROSTER);
}

export async function loadRoster({ force = false } = {}) {
  const { mainCharacter } = await getSettings();
  if (!mainCharacter) throw new LoaApiError('NO_CHARACTER', ERROR_MESSAGES.NO_CHARACTER);
  const cache = await getCache(KEYS.CACHE_ROSTER);
  if (!force && isRosterFresh(cache, mainCharacter)) return cache;
  const data = await getRoster(mainCharacter);
  return setCache(KEYS.CACHE_ROSTER, data, { mainCharacter });
}

/** 캐시의 일정에 카오스게이트 매 정시 규칙을 입힌다 (lib/schedule.js) */
const normalizeCalendarCache = (cache) => (cache ? { ...cache, data: withHourlyChaosGate(cache.data) } : cache);

export async function getCachedCalendar() {
  return normalizeCalendarCache(await getCache(KEYS.CACHE_CALENDAR));
}

/** 게임 일정은 다음 06:00까지 유효 */
export async function loadCalendar({ force = false } = {}) {
  const cache = await getCache(KEYS.CACHE_CALENDAR);
  if (!force && cache && Date.now() < cache.validUntil) return normalizeCalendarCache(cache);
  const data = await getCalendar();
  return normalizeCalendarCache(await setCache(KEYS.CACHE_CALENDAR, data, { validUntil: getNextDailyReset().getTime() }));
}

/** 날씨는 지금 지역의 것이고 30분 안이면 다시 받지 않는다 (prd.md F9) */
const WEATHER_TTL = 30 * 60 * 1000;

const sameLocation = (a, b) => a && b && a.lat === b.lat && a.lon === b.lon;

export async function getCachedWeather() {
  return getCache(KEYS.CACHE_WEATHER);
}

export async function loadWeather({ force = false } = {}) {
  const { location } = await getSettings();
  const place = location || DEFAULT_LOCATION;
  const cache = await getCache(KEYS.CACHE_WEATHER);
  // 7일 예보(days, 날짜마다 일출 · 일몰 포함)가 없는 예전 캐시는 30분 안이어도 다시 받는다 (날씨 모달)
  // 미세먼지(air) · 예상 강수량(rainMm)이 없는 예전 캐시도 다시 받는다
  const fullDays = cache?.data?.days?.[0] && 'sunriseMin' in cache.data.days[0] && 'rainMm' in cache.data.days[0] && 'air' in cache.data;
  if (!force && fullDays && sameLocation(cache.location, place) && Date.now() - cache.savedAt < WEATHER_TTL) return cache;
  // 미세먼지는 따로 받아 붙인다 — 실패해도 날씨는 그대로 (air: null → 모달에 "-")
  const [data, air] = await Promise.all([getWeather(place), getAirQuality(place).catch(() => null)]);
  data.air = air;
  return setCache(KEYS.CACHE_WEATHER, data, { location: place });
}

export async function getCachedPatch() {
  return getCache(KEYS.CACHE_PATCH);
}

/** 밸패와 직업 아이콘은 한 응답에서 같이 받는다 — 아이콘이 아직 없으면(예전 캐시) 6시간 안이어도 다시 받음 */
export async function loadPatch({ force = false } = {}) {
  const cache = await getCache(KEYS.CACHE_PATCH);
  const icons = await getCache(KEYS.CACHE_JOB_ICONS);
  const details = await getCache(KEYS.CACHE_PATCH_JOBS);
  if (!force && icons && details && cache && Date.now() - cache.savedAt < PATCH_TTL) return cache;
  const { latest, jobIcons, jobDetails } = await getPatchSite();
  if (Object.keys(jobIcons).length) await setCache(KEYS.CACHE_JOB_ICONS, jobIcons);
  await setCache(KEYS.CACHE_PATCH_JOBS, jobDetails);
  return setCache(KEYS.CACHE_PATCH, latest);
}

/** 밸패 직업 모달의 직업별 변경 항목 { patchId, url, jobs } — 없으면 null */
export async function getPatchJobs() {
  return (await getCache(KEYS.CACHE_PATCH_JOBS))?.data || null;
}

/** 원정대 목록의 직업 아이콘 { 직업 이름: 'data:image/...' } — 없으면 빈 객체 */
export async function getJobIcons() {
  return (await getCache(KEYS.CACHE_JOB_ICONS))?.data || {};
}

/* 캐릭터 상세 모달의 전투정보실 (prd.md F3) — 캐릭터 이름별로 6시간 저장.
 * 모달은 cached()로 먼저 그리고, 오래됐으면 load()로 받아 다시 그린다. */
const ARMORY_TTL = 6 * HOUR;
const ARMORY_KEEP = 30; // 원정대보다 넉넉히 — 예전 캐릭터가 계속 쌓이지 않게 오래된 것부터 버림

export const ARMORY_STORE = Object.freeze({
  async cached(name) {
    const all = await getCache(KEYS.CACHE_ARMORY);
    return all?.[name] || null;
  },
  // 아크그리드 · 코어 효과(options)를 넣기 전에 저장된 값은 6시간 안이어도 다시 받는다
  isFresh: (entry) => Boolean(entry?.data?.arkGrid)
    && entry.data.arkGrid.cores.every((c) => Array.isArray(c.options))
    && Date.now() - entry.savedAt < ARMORY_TTL,
  async load(name) {
    const data = await getArmory(name);
    const entry = { savedAt: Date.now(), data };
    const all = { ...((await getCache(KEYS.CACHE_ARMORY)) || {}), [name]: entry };
    const kept = Object.entries(all).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, ARMORY_KEEP);
    await setValue(KEYS.CACHE_ARMORY, Object.fromEntries(kept));
    return entry;
  },
});
