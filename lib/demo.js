// 체험 모드 샘플 데이터 (prd.md F8)
// API 키가 없는 사람(공모전 심사위원 등)도 설치하자마자 위젯을 모두 볼 수 있게 새 탭에서만 쓴다.
// 서비스 워커·팝업은 이 데이터를 쓰지 않는다 → 가짜 일정으로 알림이 예약되지 않는다.
// 캐릭터 이름은 지어낸 것이고, 직업 이름은 밸패 배지가 보이도록 실제 직업 이름을 쓴다.

import { getLastDailyReset, hourlyStartsOfDay } from './time.js';
import { CHAOS_GATE_NAME } from './schedule.js';

const HOUR = 60 * 60 * 1000;

/** 샘플 원정대 8명 — 아이템 레벨 내림차순 (실제 원정대 응답과 같은 모양) */
export const DEMO_ROSTER = Object.freeze([
  { name: '새벽노래', server: '체험', className: '바드', itemLevel: 1755.83, combatPower: 3912.45 },
  { name: '붉은폭풍', server: '체험', className: '버서커', itemLevel: 1721.67, combatPower: 3540.12 },
  { name: '별빛마법사', server: '체험', className: '소서리스', itemLevel: 1712.5, combatPower: 3388.7 },
  { name: '그림자칼날', server: '체험', className: '블레이드', itemLevel: 1700, combatPower: 3120.04 },
  { name: '은빛맹세', server: '체험', className: '홀리나이트', itemLevel: 1684.17, combatPower: 2870.33 },
  { name: '카드한장', server: '체험', className: '아르카나', itemLevel: 1672.5, combatPower: 2655.9 }, // 상위 6명이 모두 레이드 3개 이상 → 숙제 18개
  { name: '바람결', server: '체험', className: '기상술사', itemLevel: 1640, combatPower: 2401.18 },
  { name: '심연사냥꾼', server: '체험', className: '데빌헌터', itemLevel: 1610, combatPower: 2210.5 },
]);

/** 처음부터 몇 개는 체크돼 있어야 진행률 링 · 완료 카드가 바로 보인다 */
const DEMO_START_CHECKS = {
  새벽노래: { belgardin: true, serka: true, 'final-act': true }, // 이번 주 3개를 다 끝낸 캐릭터 (성당은 잠김)
  붉은폭풍: { serka: true, 'final-act': true },
  별빛마법사: { serka: true },
};

/**
 * 저장하지 않는 체크 저장소 — newtab.js의 checkStore와 같은 모양({ get, toggle }).
 * 새 탭을 다시 열면 처음 상태로 돌아간다.
 */
export function createDemoCheckStore() {
  let checks = structuredClone(DEMO_START_CHECKS);
  return {
    async get() {
      return structuredClone(checks);
    },
    async toggle(characterName, raidId) {
      const mine = { ...(checks[characterName] || {}) };
      if (mine[raidId]) delete mine[raidId];
      else mine[raidId] = true;
      checks = { ...checks, [characterName]: mine };
      return Boolean(mine[raidId]);
    },
  };
}

/** 오늘 06:00 기준 몇 시간 뒤 → ISO 문자열 */
const at = (dayStart, hours) => new Date(dayStart.getTime() + hours * HOUR).toISOString();

/** 시작 시각 목록 (오늘 06:00부터 몇 시간 뒤인지) */
const ISLAND_HOURS = [3, 5, 7, 13, 15, 17];            // 09 · 11 · 13 · 19 · 21 · 23시
const HOURLY_FROM_11 = Array.from({ length: 18 }, (_, i) => 5 + i); // 11시 ~ 다음 날 04시, 매시 정각

/**
 * 오늘 날짜에 맞춘 샘플 일정 — lib/loa-api.js getCalendar()와 같은 모양
 * [{ type, name, times: [ISO] }]
 */
export function demoCalendar(now = new Date()) {
  const start = getLastDailyReset(now);
  return [
    { type: 'adventureIsland', name: '하모니 섬', times: ISLAND_HOURS.filter((_, i) => i % 2 === 0).map((h) => at(start, h)) },
    { type: 'adventureIsland', name: '메데이아', times: ISLAND_HOURS.map((h) => at(start, h)) },
    { type: 'adventureIsland', name: '볼라르 섬', times: ISLAND_HOURS.filter((_, i) => i % 2 === 1).map((h) => at(start, h)) },
    { type: 'fieldBoss', name: '필드보스', times: HOURLY_FROM_11.map((h) => at(start, h)) },
    // 카오스게이트는 실제 데이터와 같이 하루 매 정시 (lib/schedule.js withHourlyChaosGate)
    { type: 'chaosGate', name: CHAOS_GATE_NAME, times: hourlyStartsOfDay(now).map((d) => d.toISOString()) },
  ];
}
