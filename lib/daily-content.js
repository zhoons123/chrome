// 캐릭터별 일일 숙제: 휴식 게이지 · "오늘 함" 체크 · 시련의 모래 개수 (prd.md F3 "일일 숙제")
//
// 저장 모양 { 캐릭터 이름: { gauges: { id: 0~200 }, done: { id: 체크한 날의 06:00(ms) }, counts: { id: 개수 } } }
// "오늘 함"은 체크한 날의 06:00 시각을 적어 두고, 지금의 06:00과 같을 때만 체크로 본다 —
// 그래서 매일 06:00에 따로 지우는 일 없이 저절로 풀린다 (브라우저가 꺼져 있었어도).
// 휴식 게이지 · 개수는 API에 없어 사용자가 직접 맞추고, 저절로 바뀌지 않는다 (자동 증가는 prd.md 9장 미정).

import { KEYS, getValue, setValue } from './storage.js';
import { getLastDailyReset } from './time.js';
import { DAILY_CONTENTS, REST_GAUGE_MAX } from '../data/dailies.js';

/** 캐릭터 아이템 레벨에 맞는 일일 숙제 */
export function dailiesFor(itemLevel) {
  const level = itemLevel ?? 0;
  return DAILY_CONTENTS.filter((d) =>
    (d.minLevel == null || level >= d.minLevel) && (d.belowLevel == null || level < d.belowLevel));
}

/** 오늘(06:00 기준) 표시 */
export const todayKey = (now = new Date()) => getLastDailyReset(now).getTime();

export const isDoneToday = (entry, id, now = new Date()) => entry.done[id] === todayKey(now);

const clampGauge = (n) => Math.min(REST_GAUGE_MAX, Math.max(0, Math.round(Number(n) || 0)));
const clampCount = (n) => Math.max(0, Math.floor(Number(n) || 0));

const normalize = (e = {}) => ({ gauges: { ...e.gauges }, done: { ...e.done }, counts: { ...e.counts } });

/**
 * 저장소 — persist가 false면(체험 모드) 메모리에만 두고 새 탭을 다시 열면 처음 상태.
 * 원정대 체크 저장소(newtab.js checkStore)와 같은 방식.
 */
export function createDailyStore({ persist = true, initial = {} } = {}) {
  let memory = structuredClone(initial);
  const readAll = async () => (persist ? getValue(KEYS.CHARACTER_DAILIES, {}) : memory);
  const writeAll = async (all) => {
    if (persist) await setValue(KEYS.CHARACTER_DAILIES, all);
    else memory = all;
  };
  const update = async (name, fn) => {
    const all = await readAll();
    const next = fn(normalize(all[name]));
    await writeAll({ ...all, [name]: next });
    return next;
  };
  return {
    async get(name) {
      return normalize((await readAll())[name]);
    },
    setGauge: (name, id, value) => update(name, (e) => ({ ...e, gauges: { ...e.gauges, [id]: clampGauge(value) } })),
    setCount: (name, id, value) => update(name, (e) => ({ ...e, counts: { ...e.counts, [id]: clampCount(value) } })),
    toggleDone: (name, id, now = new Date()) => update(name, (e) => {
      const done = { ...e.done };
      if (done[id] === todayKey(now)) delete done[id];
      else done[id] = todayKey(now);
      return { ...e, done };
    }),
  };
}
