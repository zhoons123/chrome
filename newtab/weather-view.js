// 새 탭 날씨 위젯 (prd.md F9) — 기본 자리는 위젯 버튼 줄 바로 위 가운데 (사용자 결정, 2026-12-08)
// 왼쪽부터: 날씨 아이콘 · 오늘 날짜와 현재 기온(오른쪽에 굵게 최저/최고) · 강수확률(60% 이상이면 밑에 우산 말풍선)
// 오른쪽 아래 온도계 버튼으로 위젯을 켜고 끈다 (KEYS.WEATHER_HIDDEN)
// 날짜 줄 · 기온 줄을 누르면 오늘 포함 7일 날씨 모달 (newtab/weather-modal.js, 사용자 결정 2026-12-11)

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { KEYS, getValue, setValue, getSettings, saveSettings } from '../lib/storage.js';
import { getCachedWeather, loadWeather } from '../lib/data.js';
import { weatherKind, WEATHER_LABELS, UMBRELLA_THRESHOLD, DEFAULT_LOCATION, searchPlaces, shortPlaceName } from '../lib/weather-api.js';
import { makeDraggable, clampPosition } from './drag.js';
import { openWeatherModal, updateWeatherModal } from './weather-modal.js';
import { formatAgo, kstDateKey, formatDateLabel } from '../lib/time.js';

const REFRESH_MS = 30 * 60 * 1000; // 캐시 유효 시간(30분)과 맞춘다
const MIN_SPIN_MS = 800;           // 새로고침 아이콘은 빨리 받아도 한 바퀴는 돈다 (눌렀다는 게 보이게)
const DATE_CHECK_MS = 60 * 1000;   // 날짜는 1분마다 확인 — 자정을 넘기면 날씨 갱신(30분)을 기다리지 않고 바꾼다
let current = null; // 지금 그린 캐시 { savedAt, data, location }

export async function setupWeather() {
  await setupToggle();
  await restorePin(); // 고정 위치를 먼저 놓고 나서 보여 줘야 기본 자리에서 튀어 오지 않는다
  setupPin();
  document.fonts.ready.then(placeHome); // 글꼴이 늦게 오면 위젯 버튼 · 날씨 크기가 바뀌므로 한 번 더 잰다
  setupPlacePicker();
  setupRefresh();
  await renderWeather();
  setInterval(renderWeather, REFRESH_MS);
  setInterval(updateDate, DATE_CHECK_MS);
  chrome.storage.onChanged.addListener((changes, area) => {
    // 옵션에서 지역을 바꾸면 바로 그 지역 날씨로
    if (area === 'local' && changes[KEYS.SETTINGS]) renderWeather();
  });
}

/* ───────── 켜기 · 끄기 (오른쪽 아래 온도계 버튼, prd.md F9) ───────── */

/** 꺼 두어도 날씨는 계속 받는다 — 배경 장면 · 날씨 효과가 같은 날씨를 쓰기 때문 */
async function setupToggle() {
  applyHidden(await getValue(KEYS.WEATHER_HIDDEN, false));
  document.getElementById('weather-toggle').addEventListener('click', (e) => {
    e.stopPropagation(); // 예전 오른쪽 아래 버튼처럼 눌러도 열린 패널은 닫지 않는다
    setWeatherHidden(!document.getElementById('weather').classList.contains('off'));
  });
  // 모두 닫기 (close-all.js): 날씨 버튼으로 끈 것과 같다
  document.addEventListener('loa-close-all', () => {
    if (!document.getElementById('weather').classList.contains('off')) setWeatherHidden(true);
  });
  // 다시 열기: 닫기 전에 켜져 있었으면 다시 켠다
  document.addEventListener('loa-reopen-all', (e) => {
    if (e.detail?.weather) setWeatherHidden(false);
  });
}

/** 위젯 보이기/숨기기와 온도계 버튼 모양만 바꾼다 */
function applyHidden(hidden) {
  const btn = document.getElementById('weather-toggle');
  document.getElementById('weather').classList.toggle('off', hidden);
  btn.setAttribute('aria-pressed', String(!hidden));
  btn.title = hidden ? '날씨 켜기' : '날씨 끄기';
}

/** 온도계 버튼 · 6시 방향 X 버튼 공통 — 끄면 저장해 다음 새 탭에도 꺼진 채로 */
async function setWeatherHidden(hidden) {
  if (hidden) document.getElementById('weather-place').hidden = true; // 열린 지역 창도 함께 닫는다
  applyHidden(hidden);
  await setValue(KEYS.WEATHER_HIDDEN, hidden);
}

/* ───────── 새로고침 (압핀 왼쪽, 사용자 결정 2026-12-09) ───────── */

/** 30분 캐시와 상관없이 지금 날씨를 다시 받아 그린다 — 위젯 · 날씨 모달의 새로고침 공통. 실패하면 false (저장된 날씨는 그대로) */
async function refreshNow() {
  try {
    current = await loadWeather({ force: true });
    await drawWeather(current);
    return true;
  } catch {
    return false;
  }
}

/** 날씨 모달에 넘기는 것 — 데이터는 위젯이 가진 캐시, 아이콘은 위젯과 같은 그림 */
const modalContext = () => ({ getCache: () => current, icon: weatherIcon, refresh: refreshNow });

function setupRefresh() {
  const btn = document.getElementById('weather-refresh');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    if (btn.classList.contains('spinning')) return;
    btn.classList.remove('failed');
    btn.classList.add('spinning');
    btn.setAttribute('aria-busy', 'true');
    const started = Date.now();
    const ok = await refreshNow();
    // 바퀴가 끝나는 자리에서 멈추게 — 걸린 시간을 한 바퀴 단위로 올림
    const spent = Date.now() - started;
    await new Promise((r) => setTimeout(r, Math.ceil(Math.max(spent, 1) / MIN_SPIN_MS) * MIN_SPIN_MS - spent));
    btn.classList.remove('spinning');
    btn.removeAttribute('aria-busy');
    if (!ok) {
      btn.classList.add('failed');
      btn.title = '날씨를 불러오지 못했어요 — 다시 눌러 보세요';
      setTimeout(() => { btn.classList.remove('failed'); btn.title = '날씨 새로고침'; }, 2500);
    }
  });
}

async function renderWeather() {
  const box = document.getElementById('weather');
  // 1) 저장된 날씨로 먼저 그린다
  if (!current) {
    current = await getCachedWeather();
    if (current?.data) await drawWeather(current);
  }
  // 2) 오래됐거나 지역이 바뀌었으면 새로 받아 다시 그린다
  try {
    const fresh = await loadWeather();
    if (fresh !== current) {
      current = fresh;
      await drawWeather(fresh);
    }
  } catch {
    // 3) 실패: 저장된 날씨가 있으면 그대로 두고, 없으면 카드 안에 안내
    if (!current?.data) {
      box.hidden = false;
      replaceChildren(document.getElementById('weather-main'), el('span', { class: 'wx-error' }, '날씨를 불러오지 못했어요'));
      placeHome();
    }
  }
}

const degree = (n) => (n == null ? '-' : `${n}°`);

async function drawWeather(cache) {
  const box = document.getElementById('weather');
  const w = cache.data;
  const kind = weatherKind(w.code);
  const label = WEATHER_LABELS[kind];
  const place = cache.location?.name || '';

  box.hidden = false;
  box.title = `${place} · ${label} · ${formatAgo(cache.savedAt)} 갱신`;
  box.setAttribute('aria-label',
    `${place} 날씨 ${label}, 현재 ${degree(w.temp)}, 최저 ${degree(w.min)} 최고 ${degree(w.max)}, 강수확률 ${w.rainChance ?? '-'}%`);

  replaceChildren(document.getElementById('weather-main'),
    el('span', { class: 'wx-icon', 'aria-hidden': 'true' }, weatherIcon(kind, w.isDay)),
    el('div', { class: 'wx-temp' },
      // 날짜 줄 · 기온 줄은 누르면 7일 날씨 모달 — 버튼이라 끌기(drag.js)도 이 위에서는 시작하지 않는다
      // 날짜 오른쪽에 나침반 + 짧은 지역 이름 (prd.md F9)
      el('button', { class: 'wx-date-row wx-open', type: 'button', title: '7일 날씨 보기' },
        el('span', { class: 'wx-date', id: 'weather-date' }, formatDateLabel()),
        place && el('span', { class: 'wx-loc' }, compassIcon(), shortPlaceName(place))),
      // 현재 기온 오른쪽에 최저(위) · 최고(아래)
      el('button', { class: 'wx-now-row wx-open', type: 'button', title: '7일 날씨 보기' },
        el('strong', { class: 'wx-now' }, degree(w.temp)),
        el('span', { class: 'wx-range' },
          el('span', { class: 'wx-min' }, `최저 ${degree(w.min)}`),
          el('span', { class: 'wx-max' }, `최고 ${degree(w.max)}`)))),
    el('div', { class: 'wx-rain' },
      el('span', { class: 'wx-rain-label' }, '강수확률'),
      el('strong', { class: 'wx-rain-value' }, w.rainChance == null ? '-' : `${w.rainChance}%`),
      await umbrellaBubble(w.rainChance)),
  );
  for (const b of box.querySelectorAll('.wx-open')) b.addEventListener('click', () => openWeatherModal(modalContext()));
  // 내용을 넣은 뒤에 자리를 잡는다 — 먼저 재면 저장된 날씨가 없는 첫 실행에서 빈 카드 너비로 재어 오른쪽으로 밀린다
  if (pinned) clampPosition(box, pinned.left, pinned.top);
  else placeHome();
  placeBubble();
  updateWeatherModal();
}

/** 지역 이름 앞 나침반 — 원 + 남북 바늘(북쪽만 채움) */
function compassIcon() {
  return svgEl('svg', { class: 'wx-compass', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svgEl('circle', { cx: 12, cy: 12, r: 9.5, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 }),
    svgEl('path', { d: 'M12 5.5 14.6 12h-5.2z', fill: 'currentColor' }),
    svgEl('path', { d: 'M12 18.5 9.4 12h5.2z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
}

/** 오늘 날짜(KST)가 바뀌었으면 글자만 바꾼다 */
function updateDate() {
  const node = document.getElementById('weather-date');
  const label = formatDateLabel();
  if (node && node.textContent !== label) node.textContent = label;
}

/** 강수확률 60% 이상이면 "우산을 챙겨볼까요?" — X로 닫으면 그날(KST)은 다시 띄우지 않는다 */
async function umbrellaBubble(rainChance) {
  if (rainChance == null || rainChance < UMBRELLA_THRESHOLD) return null;
  const today = kstDateKey();
  if ((await getValue(KEYS.UMBRELLA_HIDDEN_DAY, '')) === today) return null;

  const bubble = el('div', { class: 'wx-bubble', role: 'status' },
    el('span', {}, '☂ 우산을 챙겨볼까요?'),
    el('button', {
      class: 'wx-bubble-close',
      type: 'button',
      'aria-label': '우산 알림 닫기',
      onclick: async () => {
        bubble.remove();
        await setValue(KEYS.UMBRELLA_HIDDEN_DAY, today);
      },
    }, '×'));
  return bubble;
}

const BUBBLE_GAP = 16;    // 강수확률과 말풍선 사이 (CSS의 top/bottom: calc(100% + 16px)와 같게)
const SCREEN_MARGIN = 8;  // 화면 가장자리에 딱 붙지 않게

/** 위젯 아래에 말풍선이 들어갈 자리가 없으면(화면 아래쪽에 붙은 경우 등) 강수확률 위쪽에 띄운다 (prd.md F9) */
function placeBubble() {
  const bubble = document.querySelector('#weather .wx-bubble');
  if (!bubble) return;
  const anchor = bubble.parentElement.getBoundingClientRect(); // .wx-rain
  const need = bubble.offsetHeight + BUBBLE_GAP + SCREEN_MARGIN;
  const roomBelow = window.innerHeight - anchor.bottom;
  const roomAbove = anchor.top;
  // 아래가 모자라고 위가 더 넓을 때만 뒤집는다 (둘 다 모자라면 그나마 넓은 쪽)
  bubble.classList.toggle('above', roomBelow < need && roomAbove > roomBelow);
}

/* ───────── 날씨 아이콘 (직접 그린 SVG, 색은 CSS 클래스로) ───────── */
const CLOUD = 'M15 38h20a8 8 0 0 0 1-15.9A11 11 0 0 0 14.6 20 9 9 0 0 0 15 38z';

function sun(cx, cy, r) {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI / 4) * i;
    const x1 = cx + Math.cos(a) * (r + 3);
    const y1 = cy + Math.sin(a) * (r + 3);
    const x2 = cx + Math.cos(a) * (r + 7);
    const y2 = cy + Math.sin(a) * (r + 7);
    return svgEl('line', { x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1) });
  });
  return svgEl('g', { class: 'wx-sun' }, svgEl('circle', { cx, cy, r }), svgEl('g', { class: 'wx-rays' }, rays));
}

function moon(cx, cy, r) {
  // 큰 원에서 오른쪽 위로 비킨 원을 빼서 초승달
  return svgEl('path', {
    class: 'wx-moon',
    d: `M${cx + r * 0.35} ${cy - r}A${r} ${r} 0 1 0 ${cx + r} ${cy + r * 0.35}A${r * 0.8} ${r * 0.8} 0 0 1 ${cx + r * 0.35} ${cy - r}z`,
  });
}

const cloud = (cls = 'wx-cloud', transform) => svgEl('path', { class: cls, d: CLOUD, transform });

function drops(cls, count) {
  const xs = count === 2 ? [19, 29] : [16, 24, 32];
  return svgEl('g', { class: cls }, xs.map((x) => svgEl('line', { x1: x, y1: 41, x2: x - 2, y2: 46 })));
}

function weatherIcon(kind, isDay) {
  const sky = (cx, cy, r) => (isDay ? sun(cx, cy, r) : moon(cx, cy, r));
  const parts = {
    clear: () => [sky(24, 24, 9)],
    partly: () => [sky(17, 16, 7), cloud('wx-cloud', 'translate(4 2)')],
    cloudy: () => [cloud('wx-cloud back', 'translate(-5 -6) scale(0.8)'), cloud()],
    fog: () => [cloud('wx-cloud', 'translate(0 -6)'), svgEl('g', { class: 'wx-fog' },
      svgEl('line', { x1: 10, y1: 38, x2: 38, y2: 38 }), svgEl('line', { x1: 14, y1: 44, x2: 34, y2: 44 }))],
    drizzle: () => [cloud('wx-cloud', 'translate(0 -4)'), drops('wx-drops', 2)],
    rain: () => [cloud('wx-cloud', 'translate(0 -4)'), drops('wx-drops', 3)],
    snow: () => [cloud('wx-cloud', 'translate(0 -4)'), svgEl('g', { class: 'wx-flakes' },
      [16, 24, 32].map((x, i) => svgEl('circle', { cx: x, cy: i % 2 ? 45 : 42, r: 2 })))],
    thunder: () => [cloud('wx-cloud dark', 'translate(0 -4)'), svgEl('path', { class: 'wx-bolt', d: 'M25 33l-5 8h5l-3 7 8-10h-5l3-5z' })],
  };
  return svgEl('svg', { viewBox: '0 0 48 48', class: `wx-svg ${kind}` }, (parts[kind] || parts.cloudy)());
}

/* ───────── 끌어 옮기기 · 압핀 고정 (prd.md F9) ───────── */
let pinned = null; // 고정 위치 { left, top } — 없으면 위젯 버튼 줄 위 기본 자리
let movedHere = false; // 이 새 탭에서 끌어 옮겼으면 기본 자리로 되돌리지 않는다

/**
 * 고정하지 않았을 때의 기본 자리: 위젯 버튼 줄(#quick) 바로 위 가운데.
 * 간격은 위젯 버튼 → 검색창 → 메모와 같은 --stack-gap (사용자 결정, 2026-12-08)
 */
function placeHome() {
  const box = document.getElementById('weather');
  const quick = document.getElementById('quick');
  if (pinned || movedHere || !quick || box.hidden) return;
  const rect = quick.getBoundingClientRect();
  // 위젯 버튼은 나타나기 전 살짝 위로 밀려 있다(translateY) — 그 움직임을 빼고 제자리를 기준으로 잰다
  const transform = getComputedStyle(quick).transform;
  const shift = transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).m42 : 0;
  const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--stack-gap')) || 34;
  const top = rect.top - shift - gap - box.offsetHeight;
  const left = rect.left + rect.width / 2 - box.offsetWidth / 2;
  box.style.left = `${Math.round(Math.max(8, left))}px`;
  box.style.top = `${Math.round(Math.max(8, top))}px`;
}

async function restorePin() {
  pinned = await getValue(KEYS.WEATHER_PIN, null);
  const box = document.getElementById('weather');
  if (!pinned) return;
  // 아직 내용이 없어 크기를 모르므로 자리만 옮겨 두고, 화면 안으로 맞추는 것은 날씨를 그린 뒤에 한다
  box.style.left = `${pinned.left}px`;
  box.style.top = `${pinned.top}px`;
}

function setupPin() {
  const box = document.getElementById('weather');
  const pin = document.getElementById('weather-pin');
  const sync = () => {
    pin.setAttribute('aria-pressed', String(Boolean(pinned)));
    pin.title = pinned ? '위치 고정 해제 (다음 새 탭부터 위젯 버튼 위)' : '이 위치에 고정 (새 탭에서도 여기에)';
    box.classList.toggle('pinned', Boolean(pinned));
  };
  pin.addEventListener('click', async () => {
    if (pinned) {
      pinned = null;
      movedHere = true; // 고정을 풀어도 이 탭에서는 지금 자리에 둔다 (다음 새 탭부터 기본 자리)
      await setValue(KEYS.WEATHER_PIN, null);
    } else {
      const rect = box.getBoundingClientRect();
      pinned = clampPosition(box, rect.left, rect.top);
      await setValue(KEYS.WEATHER_PIN, pinned);
    }
    sync();
  });
  makeDraggable(box, {
    // 지역 설정 창 안에서는 끌지 않는다 (글자 선택 · 목록 스크롤)
    canStart: (e) => !e.target.closest('.wx-place'),
    onMove: (pos) => {
      movedHere = true;
      if (pinned) pinned = pos;
      placeBubble(); // 끌어서 아래쪽에 가까워지면 말풍선을 위로
    },
    onEnd: async (moved) => {
      if (moved && pinned) await setValue(KEYS.WEATHER_PIN, pinned); // 고정된 채로 옮기면 새 고정 위치
    },
    // 6시 방향 X 버튼에 놓으면 위젯을 끈다 — 온도계 버튼은 꺼진 상태, 압핀 고정은 끌기 전 자리 그대로 (사용자 결정, 2026-12-07)
    onDrop: (from) => {
      if (pinned) pinned = from; // 끄는 동안 바뀐 위치는 저장하지 않았으므로 메모리 값만 되돌린다
      setWeatherHidden(true);
    },
  });
  // 창 크기가 바뀌어도 화면 밖으로 나가지 않게
  window.addEventListener('resize', () => {
    if (pinned) clampPosition(box, pinned.left, pinned.top);
    else placeHome();
    placeBubble();
  });
  sync();
}

/* ───────── 톱니바퀴: 날씨 위치 설정 (prd.md F9) ───────── */
function setupPlacePicker() {
  const box = document.getElementById('weather');
  const btn = document.getElementById('weather-place-btn');
  const pop = document.getElementById('weather-place');
  const input = document.getElementById('weather-place-query');
  const list = document.getElementById('weather-place-list');
  const msg = document.getElementById('weather-place-msg');

  const open = async () => {
    const { location } = await getSettings();
    document.getElementById('weather-place-now').textContent = `지금: ${(location || DEFAULT_LOCATION).name}`;
    replaceChildren(list);
    msg.textContent = '';
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    input.focus();
  };
  const close = () => {
    pop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };

  btn.addEventListener('click', () => (pop.hidden ? open() : close()));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      close();
      btn.focus();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !box.contains(e.target)) close();
  });

  document.getElementById('weather-place-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = '찾는 중…';
    replaceChildren(list);
    let places;
    try {
      places = await searchPlaces(input.value);
    } catch (err) {
      msg.textContent = err.message;
      return;
    }
    if (!places.length) {
      msg.textContent = '찾지 못했어요. 시·군 이름이나 영어 이름으로 찾아보세요.';
      return;
    }
    msg.textContent = '';
    replaceChildren(list, places.map((p) => el('li', {},
      el('button', {
        class: 'wx-place-item',
        type: 'button',
        onclick: async () => {
          // 저장하면 storage 변경을 받아 위젯 · 배경이 그 지역 날씨로 바뀐다
          await saveSettings({ location: { name: p.name, lat: p.lat, lon: p.lon } });
          close();
        },
      }, p.label))));
  });
}
