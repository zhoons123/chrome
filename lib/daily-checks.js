// 오늘의 일정 "오늘 입장" 체크 (prd.md F4).
// 체크한 종류(모험섬·필드보스·카오스게이트)는 다음 05:55(KST)까지 알림과 페이지 배너를 보내지 않는다.
// 저장 형태: { adventureIsland: 1765140900000, ... } — 값은 알림을 다시 켤 시각(ms). 그 시각이 지나면 자동으로 체크 해제.

import { KEYS, getValue, setValue } from './storage.js';
import { getNextKstTime } from './time.js';

/** 하루가 06:00에 바뀌기 직전, 다음 날 일정 알림이 다시 오도록 05:55에 체크를 푼다 */
export const ENTRY_RESET = Object.freeze({ hour: 5, minute: 55 });

/** 아직 유효한 체크만 { 종류: 해제 시각 } */
export async function getEntryChecks(now = Date.now()) {
  const saved = await getValue(KEYS.DAILY_CHECKS, {});
  return Object.fromEntries(Object.entries(saved).filter(([, until]) => until > now));
}

export async function isEntered(type, now = Date.now()) {
  return Boolean((await getEntryChecks(now))[type]);
}

/** 체크하면 다음 05:55까지, 체크를 풀면 바로 알림을 다시 켠다 */
export async function setEntered(type, on, now = new Date()) {
  const checks = await getEntryChecks(now.getTime());
  if (on) checks[type] = getNextKstTime(ENTRY_RESET.hour, ENTRY_RESET.minute, now).getTime();
  else delete checks[type];
  await setValue(KEYS.DAILY_CHECKS, checks);
  return checks[type] ?? null;
}
