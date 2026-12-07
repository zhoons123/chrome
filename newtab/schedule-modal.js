// 오늘의 일정 — 일정 상세 모달 (prd.md F4 "일정 상세 모달").
// 다음 일정 카드나 종류 이름을 누르면 모험섬 · 필드보스 · 카오스게이트를 같은 크기의 카드로 보여 준다.
// 액자 · 닫기는 캐릭터 상세 모달(.char-modal)과 같다. 데이터는 패널이 이미 가진 캘린더라 API를 더 부르지 않는다.

import { el, replaceChildren } from '../lib/dom.js';
import { scheduleDetails } from '../lib/schedule.js';
import { formatHM, formatDateLabel, getLastDailyReset } from '../lib/time.js';

const $ = (id) => document.getElementById(id);

// 지금 연 모달의 캘린더 — 패널이 30초마다 다시 그릴 때 함께 새로 그린다 (지난 시각이 남지 않게)
let current = null;

/**
 * @param {object} opts
 * @param {Array} opts.calendar  패널의 캘린더 (lib/schedule.js 형식)
 * @param {boolean} opts.demo    체험 모드 (샘플이라 사진이 없음)
 * @param {string} [opts.focusType] 누른 종류 — 그 칸으로 스크롤해 표시
 */
export function openScheduleModal({ calendar, demo, focusType }) {
  current = { calendar, demo };
  draw();
  const dialog = $('schedule-modal');
  if (!dialog.open) dialog.showModal();
  $('schedule-modal-inner').scrollTo({ top: 0 });
  const section = focusType && $('schedule-modal-body').querySelector(`[data-type="${focusType}"]`);
  if (section) {
    section.scrollIntoView({ block: 'nearest' });
    section.classList.remove('focused');
    void section.offsetWidth; // 같은 칸을 다시 눌러도 표시 효과가 다시 돌게
    section.classList.add('focused');
  }
  $('schedule-modal-close').focus({ preventScroll: true });
}

/** 패널이 새 캘린더로 다시 그릴 때 — 모달이 열려 있으면 같이 새로 그린다 */
export function updateScheduleModal({ calendar, demo }) {
  if (!$('schedule-modal').open) return;
  current = { calendar, demo };
  draw();
}

export function setupScheduleModal() {
  const dialog = $('schedule-modal');
  $('schedule-modal-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Esc는 모달만 닫고 뒤의 일정 패널까지 닫히지 않게 (newtab/panels.js의 Esc)
  dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
}

function draw() {
  const now = new Date();
  const sections = scheduleDetails(current.calendar, now);
  replaceChildren($('schedule-modal-body'),
    el('h2', { class: 'sm-title', id: 'schedule-modal-title' }, '일정 상세'),
    current.demo && el('p', { class: 'sm-demo' }, '체험 모드 — 샘플 일정이에요. 모험섬은 사진 대신 이름 첫 글자를 보여 줘요.'),
    sections.map((s) => section(s, now)));
}

function section(s, now) {
  return el('section', { class: s.hasToday ? 'sm-section' : 'sm-section no-today', dataset: { type: s.type } },
    el('header', { class: 'sm-head' },
      el('h3', { class: 'sm-name' }, `${s.emoji} ${s.label}`),
      el('span', { class: 'sm-state' }, stateText(s, now))),
    s.cards.length
      ? el('ol', { class: 'sm-cards' }, s.cards.map((c) => card(c, now)))
      : el('p', { class: 'sm-empty' }, s.hasToday ? '오늘 남은 일정이 없어요' : '예정된 일정이 없어요'));
}

/** 칸 오른쪽 상태 — 오늘 일정이 없으면 "오늘 일정 없음" (그래서 맨 아래로 내려감) */
function stateText(s, now) {
  if (!s.hasToday) return '오늘 일정 없음';
  if (!s.cards.length) return '오늘 일정 끝';
  return `다음 ${timeText(s.cards[0].time, now)}`;
}

/** 오늘(06:00~다음 06:00)이면 시각만, 다른 날이면 날짜도 */
function timeText(time, now) {
  const today = getLastDailyReset(time).getTime() === getLastDailyReset(now).getTime();
  return today ? formatHM(time) : `${formatDateLabel(time)} ${formatHM(time)}`;
}

function card(c, now) {
  // 사진이 없으면(체험 모드 · 응답에 없음 · 못 불러옴) 이름 첫 글자
  const initial = () => el('span', { class: 'sm-initial', 'aria-hidden': 'true' }, c.name.trim().charAt(0));
  const photo = el('div', { class: 'sm-photo' });
  if (c.icon) {
    const img = el('img', { src: c.icon, alt: '', loading: 'lazy', onerror: () => img.replaceWith(initial()) });
    photo.append(img);
  } else {
    photo.append(initial());
  }
  return el('li', { class: 'sm-card' },
    photo,
    el('strong', { class: 'sm-card-name', title: c.name }, c.name),
    el('span', { class: 'sm-card-time' }, timeText(c.time, now)));
}
