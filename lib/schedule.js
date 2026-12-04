// 캘린더 데이터 → "오늘 남은 일정" 계산. 새 탭·팝업·서비스 워커가 함께 쓴다.

import { EVENT_TYPES } from './storage.js';
import { getLastDailyReset, getNextDailyReset } from './time.js';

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

/** 특정 종류·시각에 열리는 콘텐츠 이름 (알림 문구용) */
export function namesAt(calendar, type, time) {
  const ms = new Date(time).getTime();
  return (calendar || [])
    .filter((e) => e.type === type && e.times.some((iso) => new Date(iso).getTime() === ms))
    .map((e) => e.name);
}
