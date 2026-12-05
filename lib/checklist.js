// 원정대 숙제(주간 레이드) 체크 상태와 주간 초기화.

import { KEYS, getValue, setValue } from './storage.js';
import { getLastWeeklyReset } from './time.js';
import { RAIDS, MAX_RAIDS_PER_CHARACTER, RAID_CHARACTER_COUNT, WEEKLY_CLEARS_PER_CHARACTER } from '../data/raids.js';

/**
 * 캐릭터 한 명의 이번 주 숙제 수 = 보여 준 레이드 수와 주간 체크 한도(3) 중 작은 값.
 * 상위 6명이 모두 3개 이상이면 원정대 전체 숙제는 18개가 된다.
 */
export function raidQuota(raids) {
  return Math.min(raids.length, WEEKLY_CLEARS_PER_CHARACTER);
}

/** 보여 준 레이드 중 체크한 수 (한도를 넘은 옛 체크가 있어도 진행률은 한도까지만 센다) */
export function clearedCount(raids, checks = {}) {
  return Math.min(raids.filter((r) => checks[r.id]).length, raidQuota(raids));
}

/**
 * 마지막 초기화 이후 수요일 06:00이 지났으면 체크를 모두 지운다.
 * 알람은 브라우저가 꺼져 있으면 놓칠 수 있어서, 화면을 열 때도 이 함수로 한 번 더 확인한다.
 * @returns {Promise<boolean>} 초기화했으면 true
 */
export async function ensureWeeklyReset(now = new Date()) {
  const lastReset = getLastWeeklyReset(now).getTime();
  const stored = await getValue(KEYS.LAST_WEEKLY_RESET, 0);
  if (stored >= lastReset) return false;
  await setValue(KEYS.RAID_CHECKS, {});
  await setValue(KEYS.LAST_WEEKLY_RESET, lastReset);
  return true;
}

/** 아이템 레벨 상위 N명 (roster는 이미 레벨 순으로 정렬돼 있음) */
export function topCharacters(roster, count = RAID_CHARACTER_COUNT) {
  return roster.slice(0, count);
}

/**
 * 캐릭터에게 보여 줄 레이드 (prd.md F3).
 * 1. 입장 레벨이 캐릭터 레벨보다 높은 레이드는 뺀다
 * 2. 남은 것 중 입장 레벨이 높은 순으로 상위 3개 (같은 레벨이면 목록에서 뒤에 있는 것이 상위)
 * 3. extra 레이드(성당)는 3개에 세지 않고, 입장 가능하면 덧붙인다 → 1700 이상이면 3개 + 성당
 */
export function raidsFor(itemLevel) {
  const level = itemLevel ?? 0;
  const ranked = RAIDS
    .map((raid, index) => ({ raid, index }))
    .filter(({ raid }) => level >= raid.minLevel)
    .sort((a, b) => b.raid.minLevel - a.raid.minLevel || b.index - a.index)
    .map(({ raid }) => raid);
  const main = ranked.filter((r) => !r.extra).slice(0, MAX_RAIDS_PER_CHARACTER);
  const extra = ranked.filter((r) => r.extra);
  return [...main, ...extra];
}

export async function getChecks() {
  return getValue(KEYS.RAID_CHECKS, {});
}

/** 체크 토글 → 바뀐 값 반환 */
export async function toggleCheck(characterName, raidId) {
  const checks = await getChecks();
  const mine = { ...(checks[characterName] || {}) };
  mine[raidId] = !mine[raidId];
  if (!mine[raidId]) delete mine[raidId];
  checks[characterName] = mine;
  await setValue(KEYS.RAID_CHECKS, checks);
  return Boolean(mine[raidId]);
}
