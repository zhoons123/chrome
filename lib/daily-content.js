// 캐릭터별 일일/주간 숙제 체크 (prd.md F3 "일일/주간 숙제")
//
// 저장 모양 { 캐릭터 이름: { done: { 숙제 id: 체크한 기간이 시작된 시각(ms) } } }
// 일일 숙제는 그날 06:00, 주간 숙제(reset: 'weekly')는 그 주 수요일 06:00 시각을 적어 두고,
// 지금 기간의 시작 시각과 같을 때만 체크로 본다 — 그래서 따로 지우는 일 없이 저절로 풀린다 (브라우저가 꺼져 있었어도).

import { KEYS, getValue, setValue } from './storage.js';
import { getLastDailyReset, getLastWeeklyReset } from './time.js';
import { DAILY_CONTENTS } from '../data/dailies.js';

/** 캐릭터 아이템 레벨에 맞는 일일/주간 숙제 */
export function dailiesFor(itemLevel) {
  const level = itemLevel ?? 0;
  return DAILY_CONTENTS.filter((d) =>
    (d.minLevel == null || level >= d.minLevel) && (d.belowLevel == null || level < d.belowLevel));
}

const contentOf = (id) => DAILY_CONTENTS.find((d) => d.id === id);

export const isWeekly = (id) => contentOf(id)?.reset === 'weekly';

/** 지금 기간이 시작된 시각 — 일일은 오늘 06:00, 주간은 이번 주 수요일 06:00 */
export const periodKey = (id, now = new Date()) =>
  (isWeekly(id) ? getLastWeeklyReset(now) : getLastDailyReset(now)).getTime();

export const isDoneNow = (entry, id, now = new Date()) => entry.done[id] === periodKey(id, now);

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
    /** 원정대 패널처럼 여러 캐릭터를 한 번에 그릴 때 { 이름: { done } } */
    async getAll() {
      return Object.fromEntries(Object.entries(await readAll()).map(([n, e]) => [n, normalize(e)]));
    },
    async toggleDone(name, id, now = new Date()) {
      const all = await readAll();
      const done = { ...normalize(all[name]).done };
      const key = periodKey(id, now);
      if (done[id] === key) delete done[id];
      else done[id] = key;
      const next = { done };
      await writeAll({ ...all, [name]: next });
      return next;
    },
  };
}
