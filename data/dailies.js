// 캐릭터 상세 모달의 일일 숙제 (prd.md F3 "일일 숙제") — 목록과 기준 레벨은 여기서만 고친다.
//
// id         : 한 번 정하면 바꾸지 않는다 (저장된 "오늘 함" 체크가 id로 연결됨)
// minLevel   : 이 아이템 레벨 이상인 캐릭터에게만
// belowLevel : 이 아이템 레벨 미만인 캐릭터에게만
// 숙제마다 "오늘 함" 체크만 둔다 (매일 06:00 KST에 풀림). 휴식 게이지 · 시련의 모래는 넣지 않음 (사용자 결정, 2026-12-06)

export const DAILY_CONTENTS = [
  { id: 'chaos-rift', name: '혼돈의 균열', minLevel: 1730 },
  { id: 'kurzan-front', name: '쿠르잔 전선', belowLevel: 1730 },
  { id: 'guardian-raid', name: '가디언 토벌' },
  { id: 'hal-hourglass', name: '할의 모래시계', minLevel: 1730 },
];
