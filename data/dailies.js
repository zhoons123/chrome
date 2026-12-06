// 캐릭터 상세 모달의 일일/주간 숙제 (prd.md F3 "일일/주간 숙제") — 목록 · 기준 레벨 · 초기화 주기는 여기서만 고친다.
//
// id         : 한 번 정하면 바꾸지 않는다 (저장된 체크가 id로 연결됨)
// minLevel   : 이 아이템 레벨 이상인 캐릭터에게만
// belowLevel : 이 아이템 레벨 미만인 캐릭터에게만
// reset      : 'daily' = 매일 06:00 KST에 풀림 / 'weekly' = 매주 수요일 06:00 KST에 풀림 (사용자 결정, 2026-12-06)

export const DAILY_CONTENTS = [
  { id: 'chaos-rift', name: '혼돈의 균열', minLevel: 1730, reset: 'daily' },
  { id: 'kurzan-front', name: '쿠르잔 전선', belowLevel: 1730, reset: 'daily' },
  { id: 'guardian-raid', name: '가디언 토벌', reset: 'daily' },
  { id: 'hal-hourglass', name: '할의 모래시계', minLevel: 1730, reset: 'weekly' },
];
