// 캐시를 거쳐 데이터를 불러온다. 유효 시간 안이면 API를 다시 부르지 않는다. (agents.md 6장)

import { KEYS, getCache, setCache, getSettings } from './storage.js';
import { getRoster, getCalendar, LoaApiError, ERROR_MESSAGES } from './loa-api.js';
import { getLatestPatch } from './patch-api.js';
import { getWeather, DEFAULT_LOCATION } from './weather-api.js';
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
  if (!force && cache && sameLocation(cache.location, place) && Date.now() - cache.savedAt < WEATHER_TTL) return cache;
  const data = await getWeather(place);
  return setCache(KEYS.CACHE_WEATHER, data, { location: place });
}

export async function getCachedPatch() {
  return getCache(KEYS.CACHE_PATCH);
}

export async function loadPatch({ force = false } = {}) {
  const cache = await getCache(KEYS.CACHE_PATCH);
  if (!force && cache && Date.now() - cache.savedAt < PATCH_TTL) return cache;
  const data = await getLatestPatch();
  return setCache(KEYS.CACHE_PATCH, data);
}
