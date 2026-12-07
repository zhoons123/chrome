// 거래소 시세 — 품목 상세 모달 (prd.md F11 "품목 상세 모달").
// 관심 품목 카드를 누르면 왼쪽에 날짜별 평균가를 큰 선 그래프로(x축 날짜 · y축 골드, 커서 옆 말풍선은 날짜 → 골드),
// 오른쪽에 내가 등록한 관심 품목 목록 — 목록 카드를 누르면 모달을 닫지 않고 왼쪽이 그 품목으로 바뀐다.
// 액자 · 닫기는 캐릭터 상세 모달(.char-modal)과 같고, 데이터는 패널이 이미 가진 시세라 API를 더 부르지 않는다.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { isReached, changeRate, formatGold, rateLabel, chartStats } from '../lib/market.js';
import { formatDateLabel } from '../lib/time.js';
import { sparkline } from './market-spark.js';

const $ = (id) => document.getElementById(id);

// 그래프 여백 (px) — 왼쪽은 골드 눈금 숫자, 아래는 날짜 글자 자리
const PAD = { top: 30, right: 22, bottom: 40, left: 70 };
const MIN_LABEL_GAP = 58; // 날짜 글자 사이 최소 간격 — 좁으면 건너뛰며 쓴다

// { watch, data, demo, id, item, quote } — item · quote는 지금 보는 품목 (id로 watch · data에서 고름)
let current = null;
let hoverIndex = null; // 키보드로 고른 날짜 (←/→)
let resizeObserver = null;

/** 목록 · 시세에서 지금 볼 품목을 고른다 — 빠진 품목이면 목록의 첫 품목 */
function pick({ watch, data, demo, id }) {
  const item = watch.find((w) => w.id === id) || watch[0] || null;
  return { watch, data, demo, id: item?.id ?? null, item, quote: item ? data[item.id] : null };
}

/* ───────── 열기 · 닫기 ───────── */
export function openMarketModal({ watch, data, demo, id }) {
  current = pick({ watch, data, demo, id });
  hoverIndex = null;
  const dialog = $('market-modal');
  if (!dialog.open) dialog.showModal();
  draw(); // 열린 뒤에 그려야 그래프 칸의 실제 너비를 잰다
  $('market-modal-close').focus({ preventScroll: true });
}

/** 패널이 새 시세 · 목록으로 다시 그릴 때 — 열려 있으면 같이 바꾸고, 품목이 하나도 없으면 닫는다 */
export function updateMarketModal({ watch, data, demo }) {
  const dialog = $('market-modal');
  if (!dialog.open || !current) return;
  if (!watch.length) {
    dialog.close();
    return;
  }
  // 1분마다 패널을 다시 그릴 때처럼 바뀐 게 없으면 그대로 둔다 (커서 말풍선 · 포커스가 사라지지 않게)
  if (watch === current.watch && data === current.data && demo === current.demo) return;
  current = pick({ watch, data, demo, id: current.id });
  draw();
}

export function setupMarketModal() {
  const dialog = $('market-modal');
  $('market-modal-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고 뒤의 거래소 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  dialog.addEventListener('close', () => { current = null; });
  // 창 크기가 바뀌면 그래프를 그 칸 크기로 다시 그린다 (글자가 늘어나지 않게 viewBox = 실제 픽셀)
  resizeObserver = new ResizeObserver(() => { if (current && dialog.open) drawChart(); });
  resizeObserver.observe($('market-modal-inner'));
}

/** 오른쪽 목록에서 다른 품목을 고름 — 모달은 그대로, 왼쪽만 바뀐다 */
function select(id) {
  if (id === current.id) return;
  current = pick({ ...current, id });
  hoverIndex = null;
  draw();
  $('market-modal-body').querySelector(`.mm-pick[data-id="${CSS.escape(String(id))}"]`)?.focus({ preventScroll: true });
}

/* ───────── 그리기 ───────── */
function draw() {
  // 다시 그려도 목록 스크롤 자리는 그대로 (다른 품목을 눌렀을 때 목록이 맨 위로 튀지 않게)
  const keep = $('market-modal-body').querySelector('.mm-picks')?.scrollTop ?? 0;
  replaceChildren($('market-modal-body'),
    el('section', { class: 'mm-main' }, detail()),
    el('aside', { class: 'mm-side', 'aria-label': '내 관심 품목' },
      el('h3', { class: 'mm-side-title' }, '내 관심 품목', el('span', { class: 'mm-side-count' }, `${current.watch.length}개`)),
      el('ul', { class: 'mm-picks' }, current.watch.map(pickCard))));
  $('market-modal-body').querySelector('.mm-picks').scrollTop = keep;
  drawChart();
  revealPicked();
}

/** 지금 보는 품목 카드가 목록 안에서 보이게 — scrollIntoView는 좁은 창에서 모달 전체를 목록까지 내려 버려서 목록만 굴린다 */
function revealPicked() {
  const list = $('market-modal-body').querySelector('.mm-picks');
  const on = list?.querySelector('.mm-pick.on');
  if (!on) return;
  const l = list.getBoundingClientRect();
  const r = on.getBoundingClientRect();
  if (r.top < l.top) list.scrollTop -= l.top - r.top + 4;
  else if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom + 4;
}

/** 왼쪽: 고른 품목의 시세 · 큰 그래프 */
function detail() {
  const { item, quote, demo } = current;
  const price = quote?.currentMinPrice ?? null;
  const reached = isReached(item.target, price);
  const rate = rateLabel(changeRate(quote));
  const stats = chartStats(quote);
  return [
    el('header', { class: 'mm-head' },
      el('div', { class: 'mm-title-box' },
        el('h2', { class: 'mm-title', id: 'market-modal-title' }, item.name),
        subText(item) && el('span', { class: 'mm-sub' }, subText(item))),
      el('div', { class: 'mm-price' },
        el('span', { class: 'mm-label' }, '현재 최저가'),
        el('strong', { class: 'mm-now' }, formatGold(price), el('small', {}, ' 골드')),
        el('span', { class: `mk-rate ${rate.cls}` }, `전날 평균 대비 ${rate.text}`))),
    demo && el('p', { class: 'mm-demo' }, '체험 모드 — 샘플 시세예요.'),
    item.target && el('p', { class: `mm-target${reached ? ' reached' : ''}` },
      reached ? '목표 도달 · ' : '목표 · ',
      `${formatGold(item.target.price)} 골드 ${item.target.dir === 'above' ? '이상' : '이하'}`),
    summary(stats),
    el('div', { class: 'mm-chart', id: 'market-modal-chart' }),
    stats.length >= 2 && el('p', { class: 'mm-hint' }, '그래프에 커서를 올리면 그날의 평균가가 보여요. 키보드는 ←/→.'),
  ];
}

const subText = (item) => [item.bundleCount > 1 && `${item.bundleCount}개 단위`, item.grade].filter(Boolean).join(' · ');

/** 오른쪽 목록 카드 하나: 이름 · 묶음/등급 · 작은 그래프 · 현재 최저가 · 전날 대비 */
function pickCard(item) {
  const quote = current.data[item.id];
  const price = quote?.currentMinPrice ?? null;
  const rate = rateLabel(changeRate(quote));
  const on = item.id === current.id;
  const reached = isReached(item.target, price);
  return el('li', {},
    el('button', {
      class: `mm-pick${on ? ' on' : ''}${reached ? ' reached' : ''}`, type: 'button',
      dataset: { id: String(item.id) }, 'aria-pressed': String(on),
      onclick: () => select(item.id),
    },
      el('span', { class: 'mm-pick-text' },
        el('strong', { class: 'mm-pick-name', title: item.name }, item.name),
        subText(item) && el('span', { class: 'mm-pick-sub' }, subText(item))),
      sparkline(chartStats(quote)),
      el('span', { class: 'mm-pick-price' },
        el('strong', {}, formatGold(price)),
        el('span', { class: `mk-rate ${rate.cls}` }, rate.text))));
}

/** 기간 최저 · 최고 · 평균 */
function summary(stats) {
  if (stats.length < 2) return null;
  const values = stats.map((s) => s.avgPrice);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const cell = (label, value, cls = '') => el('div', { class: `mm-stat ${cls}` },
    el('span', { class: 'mm-label' }, label),
    el('strong', {}, formatGold(value)));
  return el('div', { class: 'mm-stats' },
    el('div', { class: 'mm-stat period' },
      el('span', { class: 'mm-label' }, '기간'),
      el('strong', {}, `${shortDate(stats[0].date)} ~ ${shortDate(stats.at(-1).date)} · ${stats.length}일`)),
    cell('최저', Math.min(...values), 'low'),
    cell('최고', Math.max(...values), 'high'),
    cell('평균', Math.round(avg * 10) / 10));
}

/* ───────── 날짜 글자 ───────── */
const toDate = (key) => new Date(`${key}T12:00:00+09:00`); // KST 그날 정오 — 날짜가 밀리지 않게
const shortDate = (key) => { const [, m, d] = key.split('-'); return `${Number(m)}/${Number(d)}`; };

/* ───────── 눈금 ───────── */
/** 보기 좋은 간격(1 · 2 · 5 × 10ⁿ)으로 눈금 — 2.5는 정수 골드에서 반올림돼 어긋나 보여 뺀다 */
function niceTicks(min, max, count = 5) {
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/* ───────── 큰 그래프 ───────── */
function drawChart() {
  const box = $('market-modal-chart');
  if (!box || !current) return;
  const stats = chartStats(current.quote);
  if (stats.length < 2) {
    replaceChildren(box, el('p', { class: 'mm-empty' }, '날짜별 평균가 기록이 없어요. 거래가 없던 날(0골드)은 그래프에서 빼요.'));
    return;
  }

  const W = Math.max(320, Math.floor(box.clientWidth));
  const H = Math.max(260, Math.floor(box.clientHeight));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const values = stats.map((s) => s.avgPrice);
  const target = current.item.target?.price;
  const ticks = niceTicks(Math.min(...values, target ?? Infinity), Math.max(...values, target ?? -Infinity));
  const yMin = ticks[0];
  const yMax = ticks.at(-1);
  const x = (i) => PAD.left + (i / (stats.length - 1)) * plotW;
  const y = (v) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * plotH;
  const pts = values.map((v, i) => [x(i), y(v)]);
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join('');
  const bottom = PAD.top + plotH;

  const svg = svgEl('svg', { class: 'mm-svg', viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' });
  const gradId = 'mm-area-grad';
  svg.append(svgEl('defs', {},
    svgEl('linearGradient', { id: gradId, x1: 0, y1: 0, x2: 0, y2: 1 },
      svgEl('stop', { offset: '0%', class: 'mm-grad-top' }),
      svgEl('stop', { offset: '100%', class: 'mm-grad-bottom' }))));

  // y축: 골드 눈금 + 가로 보조선, 맨 위에 축 이름
  for (const t of ticks) {
    svg.append(
      svgEl('line', { class: 'mm-grid', x1: PAD.left, x2: W - PAD.right, y1: y(t), y2: y(t) }),
      svgEl('text', { class: 'mm-tick y', x: PAD.left - 10, y: y(t), 'text-anchor': 'end', 'dominant-baseline': 'middle' }, formatGold(t)));
  }
  svg.append(svgEl('text', { class: 'mm-axis-name', x: PAD.left - 10, y: PAD.top - 14, 'text-anchor': 'end' }, '골드'));

  // x축: 날짜 — 글자가 겹치지 않게 건너뛰되 마지막 날은 꼭 쓴다
  const every = Math.max(1, Math.ceil(MIN_LABEL_GAP / (plotW / (stats.length - 1))));
  stats.forEach((s, i) => {
    const last = i === stats.length - 1;
    if (!last && (i % every !== 0 || stats.length - 1 - i < every)) return;
    svg.append(
      svgEl('line', { class: 'mm-xtick', x1: x(i), x2: x(i), y1: bottom, y2: bottom + 5 }),
      svgEl('text', { class: 'mm-tick x', x: x(i), y: bottom + 20, 'text-anchor': 'middle' }, shortDate(s.date)));
  });
  svg.append(
    svgEl('line', { class: 'mm-axis', x1: PAD.left, x2: W - PAD.right, y1: bottom, y2: bottom }),
    svgEl('text', { class: 'mm-axis-name', x: W - PAD.right, y: H - 4, 'text-anchor': 'end' }, '날짜'));

  // 목표가 점선
  if (target != null) {
    svg.append(
      svgEl('line', { class: 'mm-target-line', x1: PAD.left, x2: W - PAD.right, y1: y(target), y2: y(target) }),
      svgEl('text', { class: 'mm-target-text', x: W - PAD.right - 4, y: y(target) - 6, 'text-anchor': 'end' }, `목표 ${formatGold(target)}`));
  }

  // 면 · 선 · 점
  svg.append(
    svgEl('path', { class: 'mm-area', d: `${line}L${pts.at(-1)[0]} ${bottom}L${pts[0][0]} ${bottom}Z`, fill: `url(#${gradId})` }),
    svgEl('path', { class: 'mm-line', d: line }),
    ...pts.map(([px, py]) => svgEl('circle', { class: 'mm-point', cx: px, cy: py, r: 2.6 })));

  // 커서 안내선 · 점 (평소엔 숨김)
  const guide = svgEl('line', { class: 'mm-guide', y1: PAD.top, y2: bottom, visibility: 'hidden' });
  const dot = svgEl('circle', { class: 'mm-dot', r: 5.5, visibility: 'hidden' });
  svg.append(guide, dot);

  const tip = el('div', { class: 'mm-tip', role: 'status', hidden: true },
    el('span', { class: 'mm-tip-date' }), el('strong', { class: 'mm-tip-gold' }));
  // 선 · 면을 포함한 그림 칸 전체에서 커서를 받는다 (선이 가늘어 선 위만 받으면 잡기 어려움)
  const hit = el('div', {
    class: 'mm-hit', tabindex: '0', 'aria-label': '시세 그래프 — ←/→로 날짜 고르기',
    style: `left:${PAD.left}px;top:${PAD.top}px;width:${plotW}px;height:${plotH}px`,
  });

  const nearest = (clientX) => {
    const rect = hit.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * (stats.length - 1));
  };
  const show = (i, cx, cy) => {
    hoverIndex = i;
    const [px, py] = pts[i];
    guide.setAttribute('x1', px);
    guide.setAttribute('x2', px);
    dot.setAttribute('cx', px);
    dot.setAttribute('cy', py);
    guide.setAttribute('visibility', 'visible');
    dot.setAttribute('visibility', 'visible');
    tip.firstChild.textContent = formatDateLabel(toDate(stats[i].date));
    // 전날 대비 변동이 아니라 그날 하루의 평균 거래가 (API Stats.AvgPrice) — 헷갈리지 않게 "평균"을 붙인다
    tip.lastChild.textContent = `평균 ${formatGold(stats[i].avgPrice)} 골드`;
    tip.hidden = false;
    placeTip(tip, cx ?? px, cy ?? py, W);
  };
  const hide = () => {
    guide.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  };

  hit.addEventListener('pointermove', (e) => {
    const rect = box.getBoundingClientRect();
    show(nearest(e.clientX), e.clientX - rect.left, e.clientY - rect.top);
  });
  hit.addEventListener('pointerleave', () => { hoverIndex = null; hide(); });
  hit.addEventListener('focus', () => show(hoverIndex ?? stats.length - 1));
  hit.addEventListener('blur', hide);
  hit.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    if (step == null) return;
    e.preventDefault();
    const from = hoverIndex ?? stats.length - 1;
    show(Math.min(stats.length - 1, Math.max(0, from + step)));
  });

  replaceChildren(box, svg, hit, tip);
}

/** 말풍선을 커서 오른쪽 아래에 — 오른쪽이 모자라면 왼쪽으로 */
function placeTip(tip, cx, cy, width) {
  const gap = 14;
  const w = tip.offsetWidth;
  const left = cx + gap + w > width ? cx - gap - w : cx + gap;
  tip.style.left = `${Math.max(0, left)}px`;
  tip.style.top = `${Math.max(0, cy - tip.offsetHeight - 6)}px`;
}
