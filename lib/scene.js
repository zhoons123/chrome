// 시간대 · 날씨 → 배경 장면과 날씨 효과 고르기 (prd.md F1 "배경 장면 규칙")
// 화면에 의존하지 않는 계산만 둔다. 장면 id는 newtab/background.js의 SCENES와 같다.

import { kstParts } from './time.js';
import { weatherKind } from './weather-api.js';

/** 일출·일몰을 아직 못 받았을 때 쓰는 시각 (분) */
const FALLBACK_SUNRISE = 7 * 60;
const FALLBACK_SUNSET = 18 * 60;
const NIGHT_START = 21 * 60;

/** 맑음 묶음 — 나머지(흐림 · 안개 · 비 · 눈 · 뇌우)는 흐림 묶음 */
const CLEAR_KINDS = new Set(['clear', 'partly']);

/** 사진 위에 효과를 얹는 날씨 (맑음 · 구름 조금 · 흐림은 효과 없음) */
const EFFECT_KINDS = new Set(['drizzle', 'rain', 'thunder', 'snow', 'fog']);

/**
 * 지금이 어느 시간대인지: 'day' | 'sunset' | 'evening' | 'night'
 * 낮 = 일출+30분 ~ 일몰−60분 · 노을 = ~ 일몰+20분 · 저녁 = ~ 21:00 · 밤 = 나머지
 */
export function timeOfDay(now = new Date(), sun = {}) {
  const { hour, minute } = kstParts(now);
  const m = hour * 60 + minute;
  const sunrise = sun.sunriseMin ?? FALLBACK_SUNRISE;
  const sunset = sun.sunsetMin ?? FALLBACK_SUNSET;
  if (m < sunrise + 30) return 'night';
  if (m < sunset - 60) return 'day';
  if (m < sunset + 20) return 'sunset';
  if (m < NIGHT_START) return 'evening';
  return 'night';
}

const LIGHT_SCENES = {
  day: { clear: 'clear-day', cloudy: 'cloudy-day' },
  sunset: { clear: 'sunset', cloudy: 'cloudy-day' }, // 구름에 노을이 가려진다
  evening: { clear: 'clear-evening', cloudy: 'cloudy-night' },
  night: { clear: 'clear-evening', cloudy: 'cloudy-night' }, // 맑은 밤 사진이 없어 맑은 저녁으로 대신
};

/**
 * @param {object|null} weather lib/weather-api.js getWeather() 결과 (없으면 맑음 · 기본 일출/일몰로 본다)
 * @returns {{ time, light: string, dark: string, effect: string|null }}
 */
export function pickScene(weather, now = new Date()) {
  const time = timeOfDay(now, weather || {});
  const kind = weather?.code != null ? weatherKind(weather.code) : 'clear';
  const sky = CLEAR_KINDS.has(kind) ? 'clear' : 'cloudy';
  return {
    time,
    light: LIGHT_SCENES[time][sky],
    dark: time === 'day' ? 'day' : 'night',
    effect: EFFECT_KINDS.has(kind) ? kind : null,
  };
}
