// 캐릭터 상세 모달의 일일 숙제 (prd.md F3 "일일 숙제", 사용자 제공 2026-12-06). 이 배열만 고치면 모달에 바로 반영된다.
//
// id        : 한 번 정하면 바꾸지 않는다 (저장된 휴식 게이지 · 체크가 id로 연결됨)
// name      : 화면에 보이는 이름
// minLevel  : 이 아이템 레벨 이상인 캐릭터에게만 (없으면 제한 없음)
// belowLevel: 이 아이템 레벨 미만인 캐릭터에게만 (없으면 제한 없음)
// restGauge : true면 휴식 게이지 + "오늘 함" 체크 (매일 06:00 KST에 풀림)
// counter   : 개수만 적는 칸 { label } — 할의 모래시계의 시련의 모래

export const DAILY_CONTENTS = [
  { id: 'chaos-rift', name: '혼돈의 균열', minLevel: 1730, restGauge: true },
  { id: 'kurzan-front', name: '쿠르잔 전선', belowLevel: 1730, restGauge: true },
  { id: 'guardian-raid', name: '가디언 토벌', restGauge: true },
  { id: 'hal-hourglass', name: '할의 모래시계', minLevel: 1730, counter: { label: '시련의 모래' } },
];

/** 휴식 게이지 범위와 −/+ 한 번에 바뀌는 양 */
export const REST_GAUGE_MAX = 200;
export const REST_GAUGE_STEP = 10;
