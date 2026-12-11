// 날씨 모달 (prd.md F9 "주간 날씨 모달", 사용자 결정 2026-12-11)
// 위젯의 오늘 날짜 · 기온 줄을 누르면 연다 — 오늘 크게 + 오늘 포함 7일 카드.
// 머리 오른쪽에 지역 설정(모달 안에 도시 검색칸이 펼쳐짐) · 새로고침 버튼.
// 데이터는 위젯이 이미 받은 캐시(cache.weather)만 쓰고, 위젯이 새로 그리면 updateWeatherModal()로 함께 바뀐다.

import { el, svgEl, replaceChildren } from '../lib/dom.js';
import { getSettings, saveSettings } from '../lib/storage.js';
import { weatherKind, WEATHER_LABELS, DEFAULT_LOCATION, searchPlaces } from '../lib/weather-api.js';
import { formatAgo, kstDateKey } from '../lib/time.js';

const MIN_SPIN_MS = 800; // 새로고침 아이콘은 빨리 받아도 한 바퀴는 (위젯과 같게)
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const $ = (id) => document.getElementById(id);
let ctx = null;   // { getCache, icon, refresh } — weather-view.js가 넘겨줌
let refs = null;  // 한 번 만든 머리 · 지역 창 · 본문 칸

const degree = (n) => (n == null ? '-' : `${n}°`);
const hm = (min) => (min == null ? '-' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);

/** "2026-12-13" → { label: "12/13 (일)", weekday: 0 } — 날짜만 있는 값이라 UTC로 요일을 센다 */
function dayInfo(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { label: `${m}/${d} (${WEEKDAYS[weekday]})`, weekday };
}

function gearIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('circle', { cx: 12, cy: 12, r: 3.2 }),
    svgEl('path', { d: 'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z' }));
}
function refreshIcon() {
  return svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M20 12a8 8 0 1 1-2.34-5.66' }),
    svgEl('path', { d: 'M20 4v4.5h-4.5' }));
}

/** 모달 뼈대는 처음 열 때 한 번만 — 다시 그릴 때 지역 검색칸에 쓰던 글자가 지워지지 않게 */
function build() {
  const dialog = $('weather-modal');
  const title = el('h2', { class: 'wm-title', id: 'weather-modal-title' });
  const sub = el('p', { class: 'wm-sub' });
  const placeBtn = el('button', { class: 'wm-tool', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'wm-place' }, gearIcon(), el('span', {}, '지역 설정'));
  const refreshBtn = el('button', { class: 'wm-tool wm-refresh', type: 'button' }, refreshIcon(), el('span', {}, '새로고침'));
  const input = el('input', { class: 'wm-place-input', type: 'text', spellcheck: 'false', placeholder: '도시 이름 (예: 부산, 수원)', 'aria-label': '도시 이름' });
  const list = el('ul', { class: 'wm-place-list' });
  const msg = el('p', { class: 'wm-place-msg', role: 'status' });
  const now = el('span', { class: 'wm-place-now' });
  const form = el('form', { class: 'wm-place-form', autocomplete: 'off' }, input, el('button', { class: 'wm-place-go', type: 'submit' }, '찾기'));
  const place = el('section', { class: 'wm-place', id: 'wm-place', hidden: '' },
    el('p', { class: 'wm-place-title' }, '날씨 지역 ', now), form, list, msg);
  const content = el('div', { class: 'wm-content' });

  replaceChildren($('weather-modal-body'),
    el('header', { class: 'wm-head' },
      el('div', { class: 'wm-head-text' }, el('span', { class: 'wm-eyebrow' }, '날씨'), title, sub),
      el('div', { class: 'wm-tools' }, placeBtn, refreshBtn)),
    place,
    content);
  refs = { dialog, title, sub, placeBtn, refreshBtn, place, input, list, msg, now, content };

  // 닫기: × · Esc(dialog 기본) · 바깥(어두운 배경)
  $('weather-modal-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 지역 창이 열려 있으면 그 창부터 닫는다
  dialog.addEventListener('cancel', (e) => {
    if (!place.hidden) { e.preventDefault(); togglePlace(false); placeBtn.focus(); }
  });
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); }); // 뒤 패널까지 닫지 않게
  dialog.addEventListener('close', () => togglePlace(false));

  placeBtn.addEventListener('click', () => togglePlace(place.hidden));
  refreshBtn.addEventListener('click', refresh);
  form.addEventListener('submit', searchPlace);
}

async function togglePlace(open) {
  const { place, placeBtn, input, list, msg, now } = refs;
  if (open) {
    const { location } = await getSettings();
    now.textContent = `지금: ${(location || DEFAULT_LOCATION).name}`;
    replaceChildren(list);
    msg.textContent = '';
    input.value = '';
  }
  place.hidden = !open;
  placeBtn.setAttribute('aria-expanded', String(open));
  if (open) input.focus();
}

async function searchPlace(e) {
  e.preventDefault();
  const { input, list, msg } = refs;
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
      class: 'wm-place-item',
      type: 'button',
      onclick: async () => {
        // 저장하면 위젯이 storage 변경을 받아 그 지역 날씨를 받고, 모달도 updateWeatherModal()로 바뀐다
        msg.textContent = `${p.name} 날씨를 불러오는 중…`;
        await saveSettings({ location: { name: p.name, lat: p.lat, lon: p.lon } });
        togglePlace(false);
        refs.placeBtn.focus();
      },
    }, p.label))));
}

/** 위젯 새로고침과 같은 일 — 적어도 한 바퀴 돌고 바퀴 끝에서 멈춤, 실패하면 잠깐 붉게 */
async function refresh() {
  const btn = refs.refreshBtn;
  if (btn.classList.contains('spinning')) return;
  btn.classList.remove('failed');
  btn.classList.add('spinning');
  btn.setAttribute('aria-busy', 'true');
  const started = Date.now();
  const ok = await ctx.refresh();
  const spent = Date.now() - started;
  await new Promise((r) => setTimeout(r, Math.ceil(Math.max(spent, 1) / MIN_SPIN_MS) * MIN_SPIN_MS - spent));
  btn.classList.remove('spinning');
  btn.removeAttribute('aria-busy');
  if (!ok) {
    btn.classList.add('failed');
    refs.sub.textContent = '날씨를 불러오지 못했어요 — 저장된 날씨를 보여 줘요';
    setTimeout(() => { btn.classList.remove('failed'); draw(); }, 2500);
  }
}

/** 오늘 크게 */
function todayCard(w) {
  const kind = weatherKind(w.code);
  return el('section', { class: 'wm-today', 'aria-label': '오늘 날씨' },
    el('span', { class: 'wm-today-icon', 'aria-hidden': 'true' }, ctx.icon(kind, w.isDay)),
    el('div', { class: 'wm-today-main' },
      el('span', { class: 'wm-today-label' }, '지금'),
      el('strong', { class: 'wm-today-temp' }, degree(w.temp)),
      el('span', { class: 'wm-today-kind' }, WEATHER_LABELS[kind])),
    el('dl', { class: 'wm-today-facts' },
      fact('최저', degree(w.min), 'wm-min'),
      fact('최고', degree(w.max), 'wm-max'),
      fact('강수확률', w.rainChance == null ? '-' : `${w.rainChance}%`),
      fact('일출', hm(w.sunriseMin)),
      fact('일몰', hm(w.sunsetMin))));
}
const fact = (name, value, cls = '') => el('div', { class: `wm-fact ${cls}` }, el('dt', {}, name), el('dd', {}, value));

/** 오늘 포함 7일 — 막대는 7일 중 가장 낮은 · 높은 기온 사이에서 그날의 폭 */
function weekCards(days) {
  const today = kstDateKey();
  const tomorrow = kstDateKey(new Date(Date.now() + 24 * 60 * 60 * 1000));
  const mins = days.map((d) => d.min).filter((n) => n != null);
  const maxs = days.map((d) => d.max).filter((n) => n != null);
  const lo = Math.min(...mins);
  const hi = Math.max(...maxs);
  const span = Math.max(1, hi - lo);
  const list = el('ol', { class: 'wm-week' });
  days.forEach((d) => {
    const kind = weatherKind(d.code);
    const { label, weekday } = dayInfo(d.date);
    // 오늘 · 내일, 그 뒤는 요일 (밑에 12/13)
    const name = d.date === today ? '오늘' : d.date === tomorrow ? '내일' : `${WEEKDAYS[weekday]}요일`;
    const left = d.min == null ? 0 : ((d.min - lo) / span) * 100;
    const width = d.min == null || d.max == null ? 0 : Math.max(4, ((d.max - d.min) / span) * 100);
    list.append(el('li', { class: `wm-day${d.date === today ? ' today' : ''}${weekday === 0 ? ' sun' : ''}${weekday === 6 ? ' sat' : ''}` },
      el('div', { class: 'wm-day-head' },
        el('strong', { class: 'wm-day-name' }, name),
        el('span', { class: 'wm-day-date' }, label.split(' ')[0])),
      el('span', { class: 'wm-day-icon', 'aria-hidden': 'true' }, ctx.icon(kind, true)),
      el('span', { class: 'wm-day-kind' }, WEATHER_LABELS[kind]),
      el('div', { class: 'wm-day-temps' },
        el('strong', { class: 'wm-max' }, degree(d.max)),
        el('span', { class: 'wm-min' }, degree(d.min))),
      el('span', { class: 'wm-bar', 'aria-hidden': 'true' },
        el('span', { class: 'wm-bar-fill', style: `left:${left.toFixed(1)}%;width:${Math.min(100 - left, width).toFixed(1)}%` })),
      el('span', { class: 'wm-day-rain', title: '강수확률' }, `☂ ${d.rainChance == null ? '-' : `${d.rainChance}%`}`)));
  });
  return el('section', { class: 'wm-week-wrap', 'aria-label': '7일 날씨' },
    el('h3', { class: 'wm-section-title' }, '7일 예보'), list);
}

function draw() {
  if (!refs) return;
  const cache = ctx.getCache();
  const w = cache?.data;
  refs.title.textContent = cache?.location?.name || DEFAULT_LOCATION.name;
  refs.sub.textContent = cache?.savedAt ? `${formatAgo(cache.savedAt)} 갱신 · Open-Meteo` : '';
  if (!w) {
    replaceChildren(refs.content, el('p', { class: 'wm-empty' }, '날씨를 불러오지 못했어요'));
    return;
  }
  const days = Array.isArray(w.days) ? w.days.slice(0, 7) : [];
  replaceChildren(refs.content,
    todayCard(w),
    days.length ? weekCards(days) : el('p', { class: 'wm-empty' }, '7일 예보를 불러오는 중이에요 — 새로고침을 눌러 보세요'));
}

/** 위젯의 날짜 · 기온 줄을 누르면 */
export function openWeatherModal(context) {
  ctx = context;
  if (!refs) build();
  draw();
  if (!refs.dialog.open) refs.dialog.showModal();
  $('weather-modal-close').focus({ preventScroll: true });
}

/** 위젯이 날씨를 새로 그릴 때 — 모달이 열려 있으면 같이 바꾼다 */
export function updateWeatherModal() {
  if (refs?.dialog.open) draw();
}
