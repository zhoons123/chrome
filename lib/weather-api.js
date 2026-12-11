// Open-Meteo 날씨 · 지역 검색 (prd.md F9, 5.4). 키 없이 호출한다.
// 화면 코드는 fetch 대신 이 파일의 함수만 쓴다. 응답은 위젯에 필요한 값만 골라 돌려준다.

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

export class WeatherApiError extends Error {}

/** 옵션에서 지역을 고르지 않았을 때 쓰는 기본 지역 */
export const DEFAULT_LOCATION = Object.freeze({ name: '서울', lat: 37.5665, lon: 126.978 });

/** 우산 말풍선을 띄우는 강수확률 기준 (%) */
export const UMBRELLA_THRESHOLD = 60;

async function getJson(url, failMessage) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new WeatherApiError('날씨 서버에 연결하지 못했어요.');
  }
  if (!res.ok) throw new WeatherApiError(`${failMessage} (HTTP ${res.status})`);
  return res.json();
}

const round = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null);
const mm = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10) / 10 : null);

/**
 * 지금 날씨 + 오늘 최저/최고 · 강수확률(오늘 중 가장 높은 값) + 오늘 포함 7일 예보(날씨 모달, 같은 호출)
 * @returns {Promise<{ temp, min, max, rainChance, code, isDay, sunriseMin, sunsetMin, days: Array<{ date, code, min, max, rainChance, rainMm, sunriseMin, sunsetMin }> }>}
 */
export async function getWeather({ lat, lon }) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset',
    timezone: 'Asia/Seoul',
    forecast_days: '7',
  });
  const data = await getJson(`${FORECAST_URL}?${params}`, '날씨를 받아오지 못했어요.');
  const cur = data.current || {};
  const day = data.daily || {};
  return {
    temp: round(cur.temperature_2m),
    min: round(day.temperature_2m_min?.[0]),
    max: round(day.temperature_2m_max?.[0]),
    rainChance: round(day.precipitation_probability_max?.[0]),
    code: cur.weather_code ?? null,
    isDay: cur.is_day !== 0,
    // 배경 장면의 시간대 계산용 (lib/scene.js). 날짜가 바뀌어도 쓸 수 있게 "하루 중 몇 분"으로 저장
    sunriseMin: minuteOfDay(day.sunrise?.[0]),
    sunsetMin: minuteOfDay(day.sunset?.[0]),
    // 날짜("2026-12-11", KST)마다 하나 — days[0]이 오늘
    days: (day.time || []).map((date, i) => ({
      date,
      code: day.weather_code?.[i] ?? null,
      min: round(day.temperature_2m_min?.[i]),
      max: round(day.temperature_2m_max?.[i]),
      rainChance: round(day.precipitation_probability_max?.[i]),
      // 하루 예상 강수량(mm, 비 + 눈 녹은 물) — 소수 첫째 자리까지 (날씨 모달, 사용자 결정 2026-12-11)
      rainMm: mm(day.precipitation_sum?.[i]),
      sunriseMin: minuteOfDay(day.sunrise?.[i]),
      sunsetMin: minuteOfDay(day.sunset?.[i]),
    })),
  };
}

/**
 * 미세먼지(PM10) · 초미세먼지(PM2.5) — 지금 값 + 날짜별(시간별 예보의 평균) (날씨 모달, 사용자 결정 2026-12-11)
 * @returns {Promise<{ now: { pm10, pm25 }, days: Array<{ date, pm10, pm25 }> }>}
 */
export async function getAirQuality({ lat, lon }) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'pm10,pm2_5',
    hourly: 'pm10,pm2_5',
    timezone: 'Asia/Seoul',
    forecast_days: '7',
  });
  const data = await getJson(`${AIR_URL}?${params}`, '미세먼지를 받아오지 못했어요.');
  const hourly = data.hourly || {};
  const byDay = new Map(); // "2026-12-11" → { pm10: [], pm25: [] }
  (hourly.time || []).forEach((t, i) => {
    const date = String(t).slice(0, 10);
    if (!byDay.has(date)) byDay.set(date, { pm10: [], pm25: [] });
    const d = byDay.get(date);
    if (Number.isFinite(hourly.pm10?.[i])) d.pm10.push(hourly.pm10[i]);
    if (Number.isFinite(hourly.pm2_5?.[i])) d.pm25.push(hourly.pm2_5[i]);
  });
  const avg = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
  return {
    now: { pm10: round(data.current?.pm10), pm25: round(data.current?.pm2_5) },
    days: [...byDay].map(([date, d]) => ({ date, pm10: avg(d.pm10), pm25: avg(d.pm25) })),
  };
}

/** PM10 등급 (환경부 기준) — 좋음 0~30 · 보통 31~80 · 나쁨 81~150 · 매우나쁨 151~ */
export function dustGrade(pm10) {
  if (pm10 == null) return null;
  if (pm10 <= 30) return { id: 'good', label: '좋음' };
  if (pm10 <= 80) return { id: 'normal', label: '보통' };
  if (pm10 <= 150) return { id: 'bad', label: '나쁨' };
  return { id: 'worst', label: '매우나쁨' };
}

/** "2026-12-05T07:31"(timezone=Asia/Seoul이라 KST) → 451 (자정부터 몇 분) */
function minuteOfDay(text) {
  const m = String(text || '').match(/T(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * 도시 이름으로 지역 찾기 (옵션 화면)
 * @returns {Promise<Array<{ name, label, lat, lon }>>} label 예: "서울 · 대한민국"
 */
export async function searchPlaces(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  // 한국 도시는 "서울특별시" · "수원시"처럼 정식 이름으로만 찾아져서 "서울" · "수원"으로 쓰면 엉뚱한 마을이 나온다.
  // 그래서 흔한 뒤붙임을 붙인 이름도 함께 찾고, 인구가 많은 곳을 위로 올린다.
  const names = [q, ...KOREAN_SUFFIXES.filter((s) => !q.endsWith(s)).map((s) => q + s)];
  const lists = await Promise.all(names.map(async (name) => {
    const params = new URLSearchParams({ name, count: '5', language: 'ko', format: 'json' });
    return (await getJson(`${GEOCODE_URL}?${params}`, '지역을 찾지 못했어요.')).results || [];
  }));
  const unique = new Map();
  for (const r of lists.flat()) if (!unique.has(r.id)) unique.set(r.id, r);
  return [...unique.values()]
    .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
    .slice(0, 5)
    .map((r) => ({
      name: r.name,
      label: [r.name, r.admin1, r.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · '),
      lat: r.latitude,
      lon: r.longitude,
    }));
}

const KOREAN_SUFFIXES = ['시', '광역시', '특별시', '특별자치시', '군'];

// 위젯에 짧게 보일 때 떼는 행정 단위 — 긴 것부터 봐야 "광역시"에서 "시"만 떨어지지 않는다
const PLACE_UNITS = ['특별자치시', '특별자치도', '특별시', '광역시', '시', '군', '구', '읍', '면', '동', '리'];

/**
 * 위젯용 짧은 지역 이름 (prd.md F9): 서울특별시 → 서울, 대구광역시 → 대구, 수원시 → 수원
 * 떼고 한 글자만 남으면("중구" → "중") 어디인지 알 수 없어 그대로 둔다
 */
export function shortPlaceName(name) {
  const full = String(name || '').trim();
  const unit = PLACE_UNITS.find((u) => full.endsWith(u));
  if (!unit) return full;
  const short = full.slice(0, -unit.length).trim();
  return short.length >= 2 ? short : full;
}

/** WMO 날씨 코드 → 아이콘 종류 8가지 */
export function weatherKind(code) {
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloudy';
}

export const WEATHER_LABELS = Object.freeze({
  clear: '맑음',
  partly: '구름 조금',
  cloudy: '흐림',
  fog: '안개',
  drizzle: '이슬비',
  rain: '비',
  snow: '눈',
  thunder: '뇌우',
});
