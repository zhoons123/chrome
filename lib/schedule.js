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
  // 캘린더가 준 게이트별 이름 · 사진 · 원래 시각은 gates에 남긴다 — 일정 상세 모달이 시각마다 어떤 게이트인지 찾는다
  const gates = chaos.flatMap((e) => e.gates || [{ name: e.name, icon: e.icon || '', times: e.times }]);
  return [...calendar.filter((e) => e.type !== 'chaosGate'), { type: 'chaosGate', name: CHAOS_GATE_NAME, icon: '', times, gates }];
}

/* ───────── 일정 상세 모달 (prd.md F4 "일정 상세 모달") ───────── */
export const DETAIL_CARDS = 3; // 종류마다 카드 최대 3장

/**
 * 캘린더에 사진이 없을 때(체험 모드 포함) 쓰는 기본 그림 — 로스트아크 공식 이미지 서버 주소를 그대로 불러온다
 * (저장소에 파일을 넣지 않음, prd.md 7장 예외 · 사용자 결정 2026-12-07).
 * 주소는 2026-12 캘린더 응답의 ContentsIcon에서 확인: 세베크 아툰 · 일렁이는 악마군단(카오스게이트)
 */
const CDN_ICON = 'https://cdn-lostark.game.onstove.com/efui_iconatlas/';
export const DEFAULT_ICONS = Object.freeze({
  fieldBoss: `${CDN_ICON}achieve/achieve_14_142.png`,
  chaosGate: `${CDN_ICON}achieve/achieve_13_11.png`,
});

const minuteOf = (ms) => Math.floor(ms / 60000);
const sameDay = (a, b) => getLastDailyReset(a).getTime() === getLastDailyReset(b).getTime();

/** 지금 이후의 (시각, 그 시각의 콘텐츠들) — 시각 순 */
function slotsAfter(entries, now) {
  const slots = new Map();
  for (const e of entries) {
    for (const iso of e.times) {
      const t = new Date(iso);
      if (t <= now) continue;
      const key = minuteOf(t.getTime());
      if (!slots.has(key)) slots.set(key, { time: t, entries: [] });
      const slot = slots.get(key);
      if (!slot.entries.some((x) => x.name === e.name)) slot.entries.push(e);
    }
  }
  return [...slots.values()].sort((a, b) => a.time - b.time);
}

/** 여러 콘텐츠가 한 시각에 겹치면 이름을 함께, 사진은 첫 번째 것 */
const mergedCard = (entries, time) => ({
  name: entries.map((e) => e.name).join(' · '),
  icon: entries.find((e) => e.icon)?.icon || '',
  time,
});

/** "일렁이는 악마군단 (베른 남부)" → "일렁이는 악마군단" — 캘린더는 같은 게이트를 지역마다 따로 준다 */
const gateBaseName = (name) => String(name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

/**
 * 카오스게이트: 그 시각에 열리는 게이트 — 캘린더 시각이 딱 맞는 게이트, 없으면 그날 열리는 게이트.
 * 지역을 뗀 이름으로 모아 1~3개면 그 이름(여럿이면 함께), 그보다 많거나 없으면 모름(null)
 */
function gateAt(chaos, time) {
  const gates = chaos.gates || [];
  const exact = gates.filter((g) => g.times.some((iso) => minuteOf(new Date(iso).getTime()) === minuteOf(time.getTime())));
  const pool = exact.length ? exact : gates.filter((g) => g.times.some((iso) => sameDay(new Date(iso), time)));
  const names = [...new Set(pool.map((g) => gateBaseName(g.name)).filter(Boolean))];
  if (!names.length || names.length > DETAIL_CARDS) return null;
  return { name: names.join(' · '), icon: pool.find((g) => g.icon)?.icon || '' };
}

function cardsFor(type, entries, now) {
  const slots = slotsAfter(entries, now);
  if (!slots.length) return [];
  if (type === 'adventureIsland') {
    // 다음 모험섬 시각에 열리는 섬들 (한 장에 섬 하나)
    const next = slots[0];
    return next.entries.slice(0, DETAIL_CARDS).map((e) => ({ name: e.name, icon: e.icon || '', time: next.time }));
  }
  if (type === 'chaosGate') {
    const chaos = entries[0];
    return slots.slice(0, DETAIL_CARDS).map(({ time }) => {
      const gate = gateAt(chaos, time);
      return { name: gate?.name || CHAOS_GATE_NAME, icon: gate?.icon || DEFAULT_ICONS.chaosGate, time };
    });
  }
  // 필드보스: 카드 한 장 = 등장 시각 하나
  return slots.slice(0, DETAIL_CARDS).map(({ entries: at, time }) => {
    const card = mergedCard(at, time);
    return { ...card, icon: card.icon || DEFAULT_ICONS.fieldBoss };
  });
}

/**
 * 일정 상세 모달의 칸들. 오늘(06:00~다음 06:00) 일정이 없는 종류는 맨 아래로
 * ("오늘 입장" 체크와 상관없이, 사용자 결정 2026-12-07).
 * @returns {Array<{ type, label, emoji, hasToday: boolean, cards: Array<{ name, icon, time: Date }> }>}
 */
export function scheduleDetails(calendar, now = new Date()) {
  const groups = upcomingByType(calendar, now);
  const sections = groups.map((g) => ({
    type: g.type,
    label: g.label,
    emoji: g.emoji,
    hasToday: g.hasToday,
    cards: cardsFor(g.type, (calendar || []).filter((e) => e.type === g.type), now),
  }));
  return [...sections.filter((s) => s.hasToday), ...sections.filter((s) => !s.hasToday)];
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

/** 특정 종류·시각에 열리는 콘텐츠 이름 (알림 문구용) */
export function namesAt(calendar, type, time) {
  const ms = new Date(time).getTime();
  return (calendar || [])
    .filter((e) => e.type === type && e.times.some((iso) => new Date(iso).getTime() === ms))
    .map((e) => e.name);
}
