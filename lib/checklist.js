// 원정대 숙제(주간 레이드) 체크 상태와 주간 초기화.

import { KEYS, getValue, setValue } from './storage.js';
import { getLastWeeklyReset } from './time.js';
import { RAIDS, MAX_RAIDS_PER_CHARACTER, RAID_CHARACTER_COUNT } from '../data/raids.js';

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
 * 캐릭터가 입장할 수 있는 레이드.
 * 같은 레이드는 입장 가능한 가장 높은 난이도 하나만, 입장 레벨이 높은 순으로 최대 N개.
 */
export function raidsFor(itemLevel) {
  const best = new Map();
  for (const raid of RAIDS) {
    if ((itemLevel ?? 0) < raid.minLevel) continue;
    const prev = best.get(raid.name);
    if (!prev || raid.minLevel > prev.minLevel) best.set(raid.name, raid);
  }
  return [...best.values()].sort((a, b) => b.minLevel - a.minLevel).slice(0, MAX_RAIDS_PER_CHARACTER);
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
