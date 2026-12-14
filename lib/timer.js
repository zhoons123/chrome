// 타이머 상태 저장 · 계산 (prd.md F19) — 새 탭 · 서비스 워커 공통, 화면에는 의존하지 않는다.
// 남은 시간을 1초마다 저장하지 않고 "끝나는 시각"만 저장한다 → 새 탭을 닫거나 여러 개 열어도 같은 시간이 보인다.

import { KEYS, getValue, setValue } from './storage.js';

export const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59; // 시 칸이 두 자리라 99:59:59까지

/** 눌러서 더하는 시간 (초) */
export const TIMER_PRESETS = Object.freeze([
  { seconds: 60, label: '1분' },
  { seconds: 2 * 60, label: '2분' },
  { seconds: 5 * 60, label: '5분' },
  { seconds: 10 * 60, label: '10분' },
  { seconds: 30 * 60, label: '30분' },
  { seconds: 60 * 60, label: '1시간' },
]);

const IDLE = Object.freeze({ status: 'idle', seconds: 0, endAt: null, left: null, doneAt: null, doneSeconds: null });

export const clampSeconds = (n) => Math.min(MAX_SECONDS, Math.max(0, Math.round(Number(n) || 0)));

/** 저장된 값이 빠져 있어도 깨지지 않게 기본값을 채운다 */
export const normalizeTimer = (saved) => ({ ...IDLE, ...(saved || {}) });
export const getTimer = async () => normalizeTimer(await getValue(KEYS.TIMER, null));
export const saveTimer = (timer) => setValue(KEYS.TIMER, timer);

/** 지금 화면에 보일 초 — 도는 중이면 남은 시간(올림: 막 시작했을 때 1초 모자라 보이지 않게) */
export function shownSeconds(t, now = Date.now()) {
  if (t.status === 'running') return Math.max(0, Math.ceil((t.endAt - now) / 1000));
  if (t.status === 'paused') return Math.ceil(t.left / 1000);
  return t.seconds;
}

export function startTimer(t, now = Date.now()) {
  if (t.status === 'running') return t;
  const ms = t.status === 'paused' ? t.left : t.seconds * 1000;
  if (!(ms > 0)) return t;
  return { ...t, status: 'running', endAt: now + ms, left: null, doneAt: null };
}

export function pauseTimer(t, now = Date.now()) {
  if (t.status !== 'running' || t.endAt <= now) return t;
  return { ...t, status: 'paused', left: t.endAt - now, endAt: null };
}

/** 멈추고 0으로 */
export const resetTimer = () => ({ ...IDLE });

/** 시간 더하기 — 도는 중 · 멈춘 중이면 남은 시간과 전체 시간을 함께 늘린다 */
export function addTime(t, seconds, now = Date.now()) {
  const add = Math.min(seconds, MAX_SECONDS - Math.max(shownSeconds(t, now), t.seconds));
  if (add <= 0) return t;
  const next = { ...t, seconds: t.seconds + add };
  if (t.status === 'running') next.endAt = t.endAt + add * 1000;
  if (t.status === 'paused') next.left = t.left + add * 1000;
  return next;
}

/** 끝났으면 맞춰 둔 시간으로 되돌리고 끝난 시각을 남긴다 (아직이면 null) */
export function finishTimer(t, now = Date.now()) {
  if (t.status !== 'running' || t.endAt > now) return null;
  return { ...t, status: 'idle', endAt: null, left: null, doneAt: t.endAt, doneSeconds: t.seconds };
}

/** 끝났다는 알림 글 — 바탕화면 알림 · 웹페이지 배너 · 새 탭 알림창 공통 */
export const doneMessage = (t) => `설정한 시간(${durationLabel(t.doneSeconds)})이 지났어요`;

/** 5400 → "1시간 30분" */
export function durationLabel(seconds) {
  const parts = [[Math.floor(seconds / 3600), '시간'], [Math.floor((seconds % 3600) / 60), '분'], [seconds % 60, '초']];
  return parts.filter(([n]) => n > 0).map(([n, unit]) => `${n}${unit}`).join(' ') || '0초';
}
