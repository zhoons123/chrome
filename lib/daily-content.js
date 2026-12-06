// 캐릭터별 일일 숙제 "오늘 함" 체크 (prd.md F3 "일일 숙제")
//
// 저장 모양 { 캐릭터 이름: { done: { 숙제 id: 체크한 날의 06:00(ms) } } }
// 체크한 날의 06:00 시각을 적어 두고, 지금의 06:00과 같을 때만 체크로 본다 —
// 그래서 매일 06:00에 따로 지우는 일 없이 저절로 풀린다 (브라우저가 꺼져 있었어도).

import { KEYS, getValue, setValue } from './storage.js';
import { getLastDailyReset } from './time.js';
import { DAILY_CONTENTS } from '../data/dailies.js';

/** 캐릭터 아이템 레벨에 맞는 일일 숙제 */
export function dailiesFor(itemLevel) {
  const level = itemLevel ?? 0;
  return DAILY_CONTENTS.filter((d) =>
    (d.minLevel == null || level >= d.minLevel) && (d.belowLevel == null || level < d.belowLevel));
}

/** 오늘(06:00 기준) 표시 */
export const todayKey = (now = new Date()) => getLastDailyReset(now).getTime();

export const isDoneToday = (entry, id, now = new Date()) => entry.done[id] === todayKey(now);

// 예전에 저장된 gauges · counts(휴식 게이지 · 시련의 모래)는 읽지 않고, 다음 저장 때 사라진다
const normalize = (e = {}) => ({ done: { ...e.done } });

/**
 * 저장소 — persist가 false면(체험 모드) 메모리에만 두고 새 탭을 다시 열면 처음 상태.
 * 원정대 체크 저장소(newtab.js checkStore)와 같은 방식.
 */
export function createDailyStore({ persist = true } = {}) {
  let memory = {};
  const readAll = async () => (persist ? getValue(KEYS.CHARACTER_DAILIES, {}) : memory);
  const writeAll = async (all) => {
    if (persist) await setValue(KEYS.CHARACTER_DAILIES, all);
    else memory = all;
  };
  return {
    async get(name) {
      return normalize((await readAll())[name]);
    },
    async toggleDone(name, id, now = new Date()) {
      const all = await readAll();
      const done = { ...normalize(all[name]).done };
      if (done[id] === todayKey(now)) delete done[id];
      else done[id] = todayKey(now);
      const next = { done };
      await writeAll({ ...all, [name]: next });
      return next;
    },
  };
}
