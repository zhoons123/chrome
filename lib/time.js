// KST(Asia/Seoul, UTC+9, 서머타임 없음) 기준 시간 계산.
// 사용자 PC의 시간대와 상관없이 게임 기준 시각으로 계산하려고 UTC에 9시간을 더해 다룬다.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** 로스트아크 하루가 바뀌는 시각 (06:00) */
export const DAILY_RESET_HOUR = 6;
/** 주간 초기화 요일 (0=일 ... 3=수) */
export const WEEKLY_RESET_DAY = 3;

/** Date → KST 기준 연·월·일·시·분·요일 */
export function kstParts(date = new Date()) {
  const k = new Date(date.getTime() + KST_OFFSET_MS);
  return {
    year: k.getUTCFullYear(),
    month: k.getUTCMonth() + 1,
    day: k.getUTCDate(),
    hour: k.getUTCHours(),
    minute: k.getUTCMinutes(),
    weekday: k.getUTCDay(),
  };
}

/** KST 기준 특정 날짜·시각 → Date */
function kstDate(year, month, day, hour = 0, minute = 0) {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - KST_OFFSET_MS);
}

/**
 * API의 시간 문자열 "2026-12-04T19:00:00"(시간대 표기 없음, KST) → Date
 * 시간대 표기가 있으면 그대로 해석한다.
 */
export function parseKst(text) {
  if (!text) return null;
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(text)) return new Date(text);
  const m = String(text).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  return kstDate(+m[1], +m[2], +m[3], +m[4], +m[5]);
}

/**
 * 지금 이후 처음 돌아오는 KST hour:minute 시각.
 * 예) 오후 2시에 (5, 55) → 내일 05:55 · 새벽 2시에 (5, 55) → 오늘 05:55
 */
export function getNextKstTime(hour, minute, now = new Date()) {
  const p = kstParts(now);
  let t = kstDate(p.year, p.month, p.day, hour, minute);
  if (t <= now) t = new Date(t.getTime() + DAY_MS);
  return t;
}

/** 가장 최근에 지난 하루 시작 시각 (오늘 06:00 또는 어제 06:00) */
export function getLastDailyReset(now = new Date()) {
  const p = kstParts(now);
  let t = kstDate(p.year, p.month, p.day, DAILY_RESET_HOUR);
  if (t > now) t = new Date(t.getTime() - DAY_MS);
  return t;
}

/** date가 들어 있는 하루(06:00 ~ 다음 06:00)의 매 정시 24개 — 06:00, 07:00, … 다음 날 05:00 */
export function hourlyStartsOfDay(date = new Date()) {
  const start = getLastDailyReset(date).getTime();
  return Array.from({ length: 24 }, (_, i) => new Date(start + i * 60 * 60 * 1000));
}

/** 다음 하루 시작 시각 (06:00) */
export function getNextDailyReset(now = new Date()) {
  return new Date(getLastDailyReset(now).getTime() + DAY_MS);
}

/** 가장 최근에 지난 주간 초기화 시각 (수요일 06:00) */
export function getLastWeeklyReset(now = new Date()) {
  const lastDaily = getLastDailyReset(now);
  const weekday = kstParts(lastDaily).weekday;
  const daysBack = (weekday - WEEKLY_RESET_DAY + 7) % 7;
  return new Date(lastDaily.getTime() - daysBack * DAY_MS);
}

/** 다음 주간 초기화 시각 (수요일 06:00) */
export function getNextWeeklyReset(now = new Date()) {
  return new Date(getLastWeeklyReset(now).getTime() + WEEK_MS);
}

/** Date → KST 달력 날짜 "2026-12-05" (자정 기준 — 날씨의 "오늘"과 맞춘다) */
export function kstDateKey(date = new Date()) {
  const p = kstParts(date);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Date → "19:00" (KST) */
export function formatHM(date) {
  const p = kstParts(date);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** Date → "12월 4일 (목)" (KST) */
export function formatDateLabel(date = new Date()) {
  const p = kstParts(date);
  const names = ['일', '월', '화', '수', '목', '금', '토'];
  return `${p.month}월 ${p.day}일 (${names[p.weekday]})`;
}

/** 남은 시간 → "1시간 5분", "12분", "곧" */
export function formatRemaining(ms) {
  if (ms <= 60 * 1000) return '곧';
  const totalMin = Math.floor(ms / 60000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}일 ${h}시간`;
  if (h > 0) return m ? `${h}시간 ${m}분` : `${h}시간`;
  return `${m}분`;
}

/** 저장 시각 → "3분 전", "2시간 전" */
export function formatAgo(timestamp, now = Date.now()) {
  const min = Math.floor((now - timestamp) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}
