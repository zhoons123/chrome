// 레벨별 주간 레이드 목록 (사용자 제공, 2026-12-04). 이 배열만 고치면 화면에 바로 반영된다. (skills.md S4)
//
// id       : 한 번 정하면 바꾸지 않는다 (저장된 클리어 체크가 id로 연결됨)
// name     : 레이드 이름 (난이도는 따로 표시하지 않는다)
// minLevel : 입장 가능 아이템 레벨
// extra    : true면 "상위 N개"에 세지 않고, 입장 가능한 캐릭터에게 항상 덧붙여 보여 준다 (성당)
//
// 입장 레벨이 같으면 배열에서 뒤에 있는 레이드를 더 상위로 본다.

export const RAIDS = [
  { id: 'prologue', name: '서막', minLevel: 1620 },
  { id: 'act-1', name: '1막', minLevel: 1660 },
  { id: 'act-2', name: '2막', minLevel: 1670 },
  { id: 'act-3', name: '3막', minLevel: 1680 },
  { id: 'act-4', name: '4막', minLevel: 1700 },
  { id: 'cathedral', name: '성당', minLevel: 1700, extra: true },
  { id: 'final-act', name: '종막', minLevel: 1710 },
  { id: 'serka', name: '세르카', minLevel: 1710 },
  { id: 'belgardin', name: '벨가르딘', minLevel: 1750 },
];

/** 캐릭터 한 명에게 보여 줄 레이드 개수 (extra 레이드는 제외하고 센다) */
export const MAX_RAIDS_PER_CHARACTER = 3;

/**
 * 캐릭터 한 명이 한 주에 체크할 수 있는 레이드 수 (prd.md F3, 사용자 결정 2026-12-05).
 * 성당까지 4개가 보여도 3개를 체크하면 나머지는 비활성화되고, 진행률도 캐릭터마다 3개까지만 센다.
 */
export const WEEKLY_CLEARS_PER_CHARACTER = 3;

/** 레이드 체크칸을 보여 줄 캐릭터 수 (원정대 아이템 레벨 상위) */
export const RAID_CHARACTER_COUNT = 6;
