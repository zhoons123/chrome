// 레벨별 주간 레이드 목록.
// ※ 사용자가 실제 목록을 제공할 예정 — 아래 RAIDS 배열만 채우면 화면에 바로 반영된다. (skills.md S4)
//
// id         : 한 번 정하면 바꾸지 않는다 (저장된 클리어 체크가 id로 연결됨)
// name       : 레이드 이름 (같은 이름은 난이도 중 입장 가능한 가장 높은 것 하나만 보여 준다)
// difficulty : 난이도 표기 (예: '노말', '하드')
// minLevel   : 입장 아이템 레벨
// gates      : 관문 수 (화면 표시용)
//
// 예시)
// { id: 'raid-a-normal', name: '레이드 A', difficulty: '노말', minLevel: 1600, gates: 2 },
// { id: 'raid-a-hard',   name: '레이드 A', difficulty: '하드', minLevel: 1620, gates: 2 },

export const RAIDS = [];

/** 캐릭터 한 명에게 보여 줄 레이드 최대 개수 (미정 — prd.md 9장) */
export const MAX_RAIDS_PER_CHARACTER = 3;

/** 레이드 체크칸을 보여 줄 캐릭터 수 (원정대 아이템 레벨 상위) */
export const RAID_CHARACTER_COUNT = 6;
