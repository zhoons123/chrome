// 캘린더 데이터 → "오늘 남은 일정" 계산. 새 탭·팝업·서비스 워커가 함께 쓴다.

import { EVENT_TYPES } from './storage.js';
import { getLastDailyReset, getNextDailyReset, hourlyStartsOfDay } from './time.js';

export const CHAOS_GATE_NAME = '카오스게이트';

/**
 * 카오스게이트는 열리는 날이면 매 정시에 시작한다 (prd.md F4, 사용자 결정 2026-12-05).
 * 캘린더가 주는 시각은 그대로 쓰지 않고, 카오스게이트가 하나라도 있는 하루(06:00~다음 06:00)마다
 * 그 하루의 매 정시 24개로 바꾼다 — 열리는 요일은 캘린더를 따르고 시각만 맞춘다.
 * 이미 저장된 캐시에도 바로 적용되도록 읽을 때마다 거친다 (같은 결과라 여러 번 거쳐도 됨).
 */
export function withHourlyChaosGate(calendar) {
  if (!Array.isArray(calendar)) return calendar;
  const chaos = calendar.filter((e) => e.type === 'chaosGate');
  if (!chaos.length) return calendar;
  const dayStarts = new Set(chaos.flatMap((e) => e.times.map((iso) => getLastDailyReset(new Date(iso)).getTime())));
  const times = [...dayStarts].sort((a, b) => a - b)
    .flatMap((ms) => hourlyStartsOfDay(new Date(ms)))
    .map((d) => d.toISOString());
  return [...calendar.filter((e) => e.type !== 'chaosGate'), { type: 'chaosGate', name: CHAOS_GATE_NAME, times }];
}

/**
 * 종류별로 지금부터 오늘(다음 06:00 전)까지 남은 시작 시각을 모은다.
 * hasToday: 이미 지난 것까지 포함해 오늘(06:00~다음 06:00) 일정이 하나라도 있는지
 * @returns {Array<{ type, label, emoji, times: Date[], hasToday: boolean, namesAt: (time: Date) => string[] }>}
 */
export function upcomingByType(calendar, now = new Date()) {
  const start = getLastDailyReset(now);
  const end = getNextDailyReset(now);
  return Object.entries(EVENT_TYPES).map(([type, meta]) => {
    const entries = (calendar || []).filter((e) => e.type === type);
    const timeSet = new Map();
    let hasToday = false;
    for (const e of entries) {
      for (const iso of e.times) {
        const t = new Date(iso);
        if (t >= start && t < end) hasToday = true;
        if (t <= now || t >= end) continue;
        const names = timeSet.get(t.getTime()) || [];
        if (!names.includes(e.name)) names.push(e.name);
        timeSet.set(t.getTime(), names);
      }
    }
    const times = [...timeSet.keys()].sort((a, b) => a - b).map((ms) => new Date(ms));
    return {
      type,
      ...meta,
      times,
      hasToday,
      namesAt: (time) => timeSet.get(time.getTime()) || [],
    };
  });
}

/**
 * 하루 타임라인용: 종류별로 오늘(06:00 ~ 다음 06:00) 시작 시각을 지난 것까지 모두 모은다.
 * position은 하루 안에서의 위치(0~1), now는 지금 시각의 위치.
 * @returns {{ now: number, rows: Array<{ type, label, emoji, points: Array<{ time: Date, position: number, past: boolean }> }> }}
 */
export function dayTimeline(calendar, now = new Date()) {
  const start = getLastDailyReset(now).getTime();
  const end = getNextDailyReset(now).getTime();
  const span = end - start;
  const rows = Object.entries(EVENT_TYPES).map(([type, meta]) => {
    const seen = new Set();
    for (const e of (calendar || []).filter((x) => x.type === type)) {
      for (const iso of e.times) {
        const ms = new Date(iso).getTime();
        if (ms >= start && ms < end) seen.add(ms);
      }
    }
    const points = [...seen].sort((a, b) => a - b).map((ms) => ({
      time: new Date(ms),
      position: (ms - start) / span,
      past: ms <= now.getTime(),
    }));
    return { type, ...meta, points };
  });
  return { now: (now.getTime() - start) / span, rows };
}

/** 특정 종류·시각에 열리는 콘텐츠 이름 (알림 문구용) */
export function namesAt(calendar, type, time) {
  const ms = new Date(time).getTime();
  return (calendar || [])
    .filter((e) => e.type === type && e.times.some((iso) => new Date(iso).getTime() === ms))
    .map((e) => e.name);
}
