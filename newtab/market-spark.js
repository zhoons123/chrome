// 거래소 시세의 작은 선 그래프 — 패널 품목 줄 · 상세 모달 오른쪽 목록이 함께 쓴다 (prd.md F11)

import { svgEl } from '../lib/dom.js';

/* ───────── 작은 선 그래프 ───────── */
const SPARK_W = 72;
const SPARK_H = 26;

/** 날짜별 평균가로 그린 선 + 아래 옅은 면. 기록이 2개보다 적으면 빈 자리 */
export function sparkline(stats = []) {
  const values = stats.map((s) => s.avgPrice);
  const svg = svgEl('svg', { class: 'mk-spark', viewBox: `0 0 ${SPARK_W} ${SPARK_H}`, 'aria-hidden': 'true' });
  if (values.length < 2) return svg;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * SPARK_W,
    pad + (1 - (v - min) / span) * (SPARK_H - pad * 2),
  ]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const [lx, ly] = pts[pts.length - 1];
  svg.append(
    svgEl('path', { class: 'mk-spark-area', d: `${line}L${SPARK_W} ${SPARK_H}L0 ${SPARK_H}Z` }),
    svgEl('path', { class: 'mk-spark-line', d: line }),
    svgEl('circle', { class: 'mk-spark-dot', cx: lx.toFixed(1), cy: ly.toFixed(1), r: 2.2 }),
  );
  return svg;
}
