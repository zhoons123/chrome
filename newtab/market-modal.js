// 거래소 시세 — 품목 상세 모달 (prd.md F11 "품목 상세 모달").
// 관심 품목 카드를 누르면 왼쪽에 날짜별 평균가를 큰 선 그래프로(x축 날짜 · y축 골드, 커서 옆 말풍선은 날짜 → 골드),
// 오른쪽 위에 품목 검색, 그 밑에 내가 등록한 관심 품목 목록 — 카드를 누르면 모달을 닫지 않고 왼쪽이 그 품목으로 바뀐다.
// 액자 · 닫기는 캐릭터 상세 모달(.char-modal)과 같다. 등록한 품목은 패널이 이미 가진 시세를 쓰고,
// 검색으로 고른 등록 안 한 품목만 미리 보기로 날짜별 평균가를 한 번 받는다 (저장하지 않음).

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { isReached, changeRate, formatGold, rateLabel, chartStats } from '../lib/market.js';
import { formatDateLabel } from '../lib/time.js';
import { sparkline } from './market-spark.js';

const $ = (id) => document.getElementById(id);

// 그래프 여백 (px) — 왼쪽은 골드 눈금 숫자, 아래는 날짜 글자 자리
const PAD = { top: 30, right: 22, bottom: 40, left: 70 };
const MIN_LABEL_GAP = 58; // 날짜 글자 사이 최소 간격 — 좁으면 건너뛰며 쓴다

// { watch, data, demo, id, item, quote, registered } — item · quote는 지금 보는 품목 (id로 watch · data에서 고름)
let current = null;
let hoverIndex = null; // 키보드로 고른 날짜 (←/→)
let resizeObserver = null;
let actions = null;    // 패널(market-view.js)이 넘겨준 동작 { register, unregister, setTarget, search, categories, preview }
let message = '';      // 별 버튼 · 새로고침 · 금액 알림 설정이 실패했을 때 안내
let refreshing = null; // 새로고침 중인 품목 id (버튼이 돌고 다시 누를 수 없음)
let refreshStart = 0; // 새로고침을 누른 시각 — 다시 그려진 아이콘도 같은 각도에서 이어 돌게
const SPIN_TURN_MS = 800; // 아이콘 한 바퀴 (CSS mm-spin 0.8s와 같게)
const MIN_SPIN_TURNS = 2; // 빨리 끝나도 적어도 2바퀴는 돈다 (사용자 결정, 2026-12-08)
// 오른쪽 위 검색창 — 모달을 열 때 한 번 만들어 다시 그릴 때마다 옮겨 붙인다 (입력한 글자 · 결과가 남게)
let finder = null;     // { box, form, input, select, results, hits, status }

/**
 * 목록 · 시세에서 지금 볼 품목을 고른다.
 * 별을 눌러 등록을 취소한 품목은 목록에서 빠져도 모달을 닫기 전까지 그대로 보여 준다 (다시 별을 눌러 되돌릴 수 있게)
 */
function pick({ watch, data, demo, id }, prev = null) {
  const found = watch.find((w) => w.id === id);
  if (found) return { watch, data, demo, id, item: found, quote: data[id] ?? prev?.quote ?? null, registered: true };
  if (prev?.item?.id === id) return { watch, data, demo, id, item: prev.item, quote: prev.quote, registered: false };
  const first = watch[0] || null;
  return { watch, data, demo, id: first?.id ?? null, item: first, quote: first ? data[first.id] : null, registered: !!first };
}

/* ───────── 열기 · 닫기 ───────── */
export function openMarketModal({ watch, data, demo, id, actions: acts }) {
  actions = acts;
  current = pick({ watch, data, demo, id });
  hoverIndex = null;
  message = '';
  finder = createFinder();
  const dialog = $('market-modal');
  if (!dialog.open) dialog.showModal();
  draw(); // 열린 뒤에 그려야 그래프 칸의 실제 너비를 잰다
  $('market-modal-close').focus({ preventScroll: true });
}

/** 패널이 새 시세 · 목록으로 다시 그릴 때 — 열려 있으면 같이 바꾼다 (등록을 취소한 품목은 계속 보여 줌) */
export function updateMarketModal({ watch, data, demo }) {
  const dialog = $('market-modal');
  if (!dialog.open || !current) return;
  // 1분마다 패널을 다시 그릴 때처럼 바뀐 게 없으면 그대로 둔다 (커서 말풍선 · 포커스가 사라지지 않게)
  if (watch === current.watch && data === current.data && demo === current.demo) return;
  const next = pick({ watch, data, demo, id: current.id }, current);
  if (!next.item) {
    dialog.close();
    return;
  }
  current = next;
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
  message = '';
  draw();
  $('market-modal-body').querySelector(`.mm-pick[data-id="${CSS.escape(String(id))}"]`)?.focus({ preventScroll: true });
}

/* ───────── 그리기 ───────── */
function draw() {
  // 다시 그려도 목록 스크롤 자리 · 검색창 포커스는 그대로 (다른 품목을 눌렀을 때 목록이 맨 위로 튀지 않게)
  const keep = $('market-modal-body').querySelector('.mm-picks')?.scrollTop ?? 0;
  const focusInFinder = finder?.box.contains(document.activeElement) ? document.activeElement : null;
  renderHits();
  replaceChildren($('market-modal-body'),
    el('section', { class: 'mm-main' }, detail()),
    // 오른쪽: 위 = 품목 검색, 아래 = 내 관심 품목 (사용자 결정, 2026-12-07)
    el('aside', { class: 'mm-side', 'aria-label': '품목 검색 · 내 관심 품목' },
      finder.box,
      el('h3', { class: 'mm-side-title' }, '내 관심 품목', el('span', { class: 'mm-side-count' }, `${current.watch.length}개`)),
      el('ul', { class: 'mm-picks' }, current.watch.map(pickCard)),
      !current.watch.length && el('p', { class: 'mm-side-empty' }, '등록한 품목이 없어요. 검색해서 별을 눌러 등록해 보세요.')));
  $('market-modal-body').querySelector('.mm-picks').scrollTop = keep;
  focusInFinder?.focus({ preventScroll: true });
  drawChart();
  revealPicked();
}

/* ───────── 오른쪽 위 품목 검색 (패널 "+ 품목"과 같은 검색) ───────── */
function createFinder() {
  const input = el('input', {
    class: 'mk-input mm-find-input', type: 'search', placeholder: '품목 이름 (예: 운명의 파괴석)',
    'aria-label': '거래소 품목 이름', autocomplete: 'off',
  });
  const select = el('select', { class: 'mk-select mm-find-cat', 'aria-label': '분류' }, el('option', { value: '' }, '전체 분류'));
  const form = el('form', { class: 'mm-find', role: 'search' },
    input, select, el('button', { class: 'mk-btn primary', type: 'submit' }, '검색'));
  const results = el('ul', { class: 'mm-founds', 'aria-live': 'polite' });
  const box = el('div', { class: 'mm-finder' }, el('h3', { class: 'mm-side-title' }, '품목 검색'), form, results);
  const f = { box, form, input, select, results, hits: [], status: '' };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runFinder();
  });
  // 분류는 패널과 같은 저장소에서 (하루 저장) — 못 받아도 이름 검색은 된다
  actions.categories().then((cats) => {
    select.append(...cats.map((c) => el('option', { value: String(c.code) }, c.name)));
  }).catch(() => {});
  return f;
}

async function runFinder() {
  const f = finder;
  const name = f.input.value.trim();
  if (!name.replace(/\s+/g, '')) {
    f.status = '품목 이름을 입력해 주세요.';
    f.hits = [];
    renderHits();
    f.input.focus();
    return;
  }
  const categoryCode = f.select.value;
  f.status = categoryCode ? '찾는 중…' : '모든 분류에서 찾는 중…';
  f.hits = [];
  renderHits();
  try {
    const found = await actions.search({ name, categoryCode });
    if (f !== finder) return; // 그사이 모달을 닫았다 열었으면 버림
    f.hits = found.slice(0, 10);
    f.status = found.length ? '' : '찾는 품목이 없어요.';
  } catch (err) {
    if (f !== finder) return;
    f.status = err.code === 'HTTP' && !categoryCode ? '분류를 고른 뒤 다시 찾아 주세요.' : (err.message || '찾지 못했어요.');
  }
  renderHits();
}

/** 검색 결과: 이름 · 분류/등급/묶음 · 현재 최저가, 이미 등록한 품목은 "등록됨" */
function renderHits() {
  if (!finder) return;
  const have = new Set(current.watch.map((w) => w.id));
  replaceChildren(finder.results,
    finder.status && el('li', { class: 'mm-found-note' }, finder.status),
    finder.hits.map((h) => el('li', {},
      el('button', {
        class: `mm-found${h.id === current.id ? ' on' : ''}`, type: 'button',
        onclick: () => (have.has(h.id) ? select(h.id) : previewItem(h)),
      },
        el('span', { class: 'mm-found-text' },
          el('strong', { class: 'mm-found-name', title: h.name }, h.name),
          el('span', { class: 'mm-found-sub' }, [h.categoryName, h.grade, h.bundleCount > 1 && `${h.bundleCount}개 단위`].filter(Boolean).join(' · '))),
        el('span', { class: 'mm-found-price' }, have.has(h.id) ? '등록됨' : formatGold(h.currentMinPrice))))));
}

/** 등록하지 않은 검색 결과를 왼쪽에 미리 보기 — 저장하지 않고, 별을 누르면 그때 등록 */
async function previewItem(found) {
  const item = {
    id: found.id, name: found.name, grade: found.grade, bundleCount: found.bundleCount,
    categoryCode: found.categoryCode ?? null, target: null,
  };
  const quote = { currentMinPrice: found.currentMinPrice ?? null, yDayAvgPrice: found.yDayAvgPrice ?? null, recentPrice: found.recentPrice ?? null, stats: [] };
  current = { ...current, id: found.id, item, quote, registered: false, loading: true };
  hoverIndex = null;
  message = '';
  draw();
  try {
    const full = await actions.preview(found);
    if (current?.id !== found.id) return;
    current = { ...current, quote: full ? { ...quote, ...full } : quote, loading: false };
  } catch (err) {
    if (current?.id !== found.id) return;
    current = { ...current, loading: false };
    message = err.message || '시세 기록을 불러오지 못했어요.';
  }
  draw();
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
    // 왼쪽 위: "거래소 시세" 배지 → 품목 이름 · 오른쪽에 현재 최저가(한 줄) / 오른쪽 위: 별(등록 · 취소)
    // 종 버튼은 없앴다 — 금액 알림 설정 카드가 늘 보여서 (사용자 결정, 2026-12-07)
    // 이름 밑 등급 줄은 두지 않는다 (사용자 결정, 2026-12-07)
    el('header', { class: 'mm-head' },
      el('div', { class: 'mm-title-box' },
        el('span', { class: 'mm-eyebrow' }, '거래소 시세'),
        el('div', { class: 'mm-name-row' },
          el('h2', { class: 'mm-title', id: 'market-modal-title' }, item.name),
          el('div', { class: 'mm-price' },
            el('span', { class: 'mm-label' }, '현재 최저가'),
            el('strong', { class: 'mm-now' }, formatGold(price), el('small', {}, ' 골드')),
            el('span', { class: `mk-rate ${rate.cls}` }, `전날 평균 대비 ${rate.text}`)))),
      tools()),
    message && el('p', { class: 'mm-message', role: 'alert' }, message),
    demo && el('p', { class: 'mm-demo' }, '체험 모드 — 샘플 시세예요. 등록 · 알림을 바꿔 볼 수 있지만 저장하지 않고 알림도 보내지 않아요.'),
    // 작게 줄인 기간 최저 · 최고 · 평균 옆 남는 자리에 금액 알림 설정 카드
    el('div', { class: 'mm-overview' }, summary(stats), alertCard(item, reached)),
    el('div', { class: 'mm-chart', id: 'market-modal-chart' }),
    stats.length >= 2 && el('p', { class: 'mm-hint' }, '그래프에 커서를 올리면 그날의 평균가가 보여요. 키보드는 ←/→.'),
  ];
}

/* ───────── 새로고침 · 별(등록 · 취소) ───────── */
function tools() {
  const { item, registered } = current;
  const busy = refreshing === item.id;
  return el('div', { class: 'mm-tools' },
    // 별 왼쪽: 이 품목의 시세만 지금 다시 받기 (사용자 결정, 2026-12-07)
    el('button', {
      class: `mm-tool mm-refresh${busy ? ' spinning' : ''}`, type: 'button',
      title: '시세 새로고침', 'aria-label': `${item.name} 시세 새로고침`,
      'aria-busy': String(busy), disabled: busy || current.loading,
      // 도는 중에 다시 그려져도(패널 갱신 등) 처음부터가 아니라 지금 각도에서 이어 돈다
      style: busy ? `--spin-delay: ${-(Date.now() - refreshStart)}ms` : null,
      onclick: refreshCurrent,
    }, refreshIcon()),
    el('button', {
      class: `mm-tool mm-star${registered ? ' on' : ''}`, type: 'button',
      'aria-pressed': String(registered),
      title: registered ? '관심 품목에서 빼기' : '관심 품목으로 등록',
      'aria-label': registered ? `${item.name} 관심 품목 등록 취소` : `${item.name} 관심 품목 등록`,
      onclick: toggleRegister,
    }, starIcon(registered)));
}

/** 새로고침: 지금 보는 품목의 현재 최저가 · 날짜별 평균가를 새로 받는다 (등록한 품목은 저장 → 패널도 바뀜) */
async function refreshCurrent() {
  const { item, registered, quote } = current;
  const id = item.id;
  refreshing = id;
  refreshStart = Date.now();
  message = '';
  draw();
  try {
    const fresh = await actions.refreshItem(item, { registered, prev: quote });
    await finishSpin();
    // 등록한 품목은 패널이 다시 그리며 모달도 바뀐다. 미리 보기는 여기서 바꾼다
    if (!registered && fresh && current?.id === id) current = { ...current, quote: { ...current.quote, ...fresh } };
  } catch (err) {
    await finishSpin();
    if (current?.id === id) message = err.message || '시세를 새로 받지 못했어요. 잠시 뒤 다시 해 주세요.';
  } finally {
    refreshing = null;
  }
  if (current?.id !== id) return;
  draw();
  $('market-modal-body').querySelector('.mm-refresh')?.focus({ preventScroll: true });
}

/** 받기가 끝나도 아이콘이 적어도 2바퀴 · 바퀴가 딱 끝나는 자리까지 돌고 멈추게 기다린다 (움직임 줄이기면 바로) */
function finishSpin() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  const elapsed = Date.now() - refreshStart;
  const turns = Math.max(MIN_SPIN_TURNS, Math.ceil(elapsed / SPIN_TURN_MS));
  return new Promise((r) => setTimeout(r, turns * SPIN_TURN_MS - elapsed));
}

function refreshIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66' }),
    svgEl('path', { d: 'M20 4v5h-5' }));
}

/** 별: 등록돼 있으면 빼고, 빠져 있으면 다시 등록 (목표가는 되살림) */
async function toggleRegister() {
  const { item, quote, registered } = current;
  message = '';
  try {
    if (registered) await actions.unregister(item.id);
    else await actions.register(item, quote);
  } catch (err) {
    message = err.message || '바꾸지 못했어요. 잠시 뒤 다시 해 주세요.';
    draw();
  }
  $('market-modal-body').querySelector('.mm-star')?.focus({ preventScroll: true });
}

/**
 * 금액 알림 설정 카드: 이 금액 이하로 내려가면 / 이상으로 오르면 바탕화면 알림 (prd.md F11 목표가 — 알림은 서비스 워커가 보냄).
 * 첫 줄 금액 칸, 그 밑 줄에 방향 · 저장 (· 알림 끄기). 등록하지 않은 품목은 안내만
 */
function alertCard(item, reached) {
  const head = el('div', { class: 'mm-alert-head' },
    el('span', { class: 'mm-alert-title' }, '금액 알림 설정'),
    current.registered && item.target && el('span', { class: `mm-alert-state${reached ? ' reached' : ''}` },
      `${reached ? '목표 도달' : '설정됨'} · ${formatGold(item.target.price)} 골드 ${item.target.dir === 'above' ? '이상' : '이하'}`));
  if (!current.registered) {
    return el('div', { class: 'mm-alert off' }, head, el('p', { class: 'mm-alert-off' }, '별을 눌러 등록하면 금액 알림을 정할 수 있어요.'));
  }
  const input = el('input', {
    class: 'mk-input', type: 'number', min: '0', step: 'any', inputmode: 'decimal', id: 'mm-alert-price',
    placeholder: '골드', 'aria-label': '알림 받을 금액', value: item.target ? String(item.target.price) : '',
  });
  const dir = el('select', { class: 'mk-select', 'aria-label': '방향' },
    el('option', { value: 'below' }, '이하로 내려가면'),
    el('option', { value: 'above' }, '이상으로 오르면'));
  dir.value = item.target?.dir || 'below';
  const save = async (target) => {
    try {
      await actions.setTarget(item.id, target);
    } catch (err) {
      message = err.message || '저장하지 못했어요.';
    }
    draw();
    $('mm-alert-price')?.focus({ preventScroll: true });
  };
  const form = el('form', { class: 'mm-alert' },
    head,
    el('label', { class: 'mm-alert-price' }, input),
    el('div', { class: 'mm-alert-row' },
      dir,
      el('button', { class: 'mk-btn primary', type: 'submit' }, '저장'),
      item.target && el('button', { class: 'mk-btn', type: 'button', onclick: () => save(null) }, '알림 끄기')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const price = Number(input.value);
    if (!Number.isFinite(price) || price <= 0) {
      input.focus();
      return;
    }
    save({ price, dir: dir.value });
  });
  return form;
}

function starIcon(filled) {
  return svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' },
    svgEl('path', { d: 'M12 3.4l2.65 5.37 5.93.86-4.29 4.18 1.01 5.9L12 16.92l-5.3 2.79 1.01-5.9-4.29-4.18 5.93-.86z' }));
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
    replaceChildren(box, el('p', { class: 'mm-empty' }, current.loading
      ? '시세 기록을 불러오는 중…'
      : '날짜별 평균가 기록이 없어요. 거래가 없던 날(0골드)은 그래프에서 빼요.'));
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
