// 타이머 패널 (prd.md F19): 시 · 분 · 초 직접 입력 · 위/아래 화살표(누르고 있으면 계속) · 시간 더하기 버튼 · 시작/일시정지/초기화
// 패널 열기 · 끌기 · 압핀은 panels.js가 한다. 끝났다는 알림(바탕화면 · 웹페이지 배너)은 서비스 워커가 보내고,
// 새 탭에는 content script가 들어갈 수 없어서 이 파일이 같은 모양의 알림창을 띄운다.

import { el, replaceChildren } from '../lib/dom.js';
import { KEYS } from '../lib/storage.js';
import { formatHM } from '../lib/time.js';
import {
  TIMER_PRESETS, getTimer, saveTimer, normalizeTimer, shownSeconds, clampSeconds,
  startTimer, pauseTimer, resetTimer, addTime, doneMessage,
} from '../lib/timer.js';

const UNITS = [
  { key: 'h', label: '시', name: '시간', seconds: 3600 },
  { key: 'm', label: '분', name: '분', seconds: 60 },
  { key: 's', label: '초', name: '초', seconds: 1 },
];
const HOLD_DELAY_MS = 400; // 이만큼 누르고 있으면 계속 바뀌기 시작
const HOLD_SLOW_MS = 110;
const HOLD_FAST_MS = 45; // 오래 누르면 더 빨리
const HOLD_FAST_AFTER = 12;
const SAVE_DELAY_MS = 250; // 화살표를 누르고 있는 동안 한 칸마다 저장하지 않게
const ALERT_SHOW_MS = 30 * 1000; // 웹페이지 배너(content/banner.js)와 같은 시간
const pad = (n) => String(n).padStart(2, '0');

let timer = normalizeTimer(null);
let saveId = null;
let holding = false;
let askedEnd = null; // 끝났는지 확인해 달라고 이미 보낸 종료 시각
const inputs = {};
const steppers = [];
let bar, note, mainBtn, resetBtn;

export async function setupTimer() {
  const body = document.getElementById('timer-body');
  if (!body) return;
  build(body);
  timer = await getTimer();
  draw();
  setInterval(tick, 200);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEYS.TIMER]) return;
    const next = normalizeTimer(changes[KEYS.TIMER].newValue);
    if (next.doneAt && next.doneAt !== timer.doneAt) showAlert(next);
    // 이 탭에서 시간을 고치는 중이면 늦게 온 예전 저장값으로 덮지 않는다
    if (next.status === 'idle' && timer.status === 'idle' && (saveId || holding || isTyping())) return;
    timer = next;
    draw();
  });
}

const isTyping = () => Object.values(inputs).includes(document.activeElement);

/* ───────── 화면 만들기 ───────── */
function build(body) {
  const cols = UNITS.map((unit, i) => [
    i > 0 && el('span', { class: 'tm-colon', 'aria-hidden': 'true' }, ':'),
    el('div', { class: 'tm-unit' },
      stepper(unit, 1),
      inputs[unit.key] = numberInput(unit),
      stepper(unit, -1),
      el('span', { class: 'tm-unit-label', 'aria-hidden': 'true' }, unit.label)),
  ]);
  bar = el('i');
  note = el('p', { class: 'tm-note', role: 'status' });
  mainBtn = el('button', { class: 'mk-btn primary', type: 'button', onclick: onMain }, '시작');
  resetBtn = el('button', { class: 'mk-btn', type: 'button', onclick: () => commit(resetTimer()) }, '초기화');
  replaceChildren(body,
    el('div', { class: 'tm-clock', role: 'group', 'aria-label': '타이머 시간' }, cols),
    el('div', { class: 'tm-bar', 'aria-hidden': 'true' }, bar),
    el('div', { class: 'tm-presets', role: 'group', 'aria-label': '시간 더하기' },
      TIMER_PRESETS.map((p) => el('button', {
        class: 'mk-btn', type: 'button', 'aria-label': `${p.label} 더하기`, onclick: () => onPreset(p.seconds),
      }, `+${p.label}`))),
    el('div', { class: 'tm-actions' }, mainBtn, resetBtn),
    note);
}

function numberInput(unit) {
  const input = el('input', {
    class: 'tm-input', type: 'text', inputmode: 'numeric', maxlength: '2', value: '00', autocomplete: 'off', 'aria-label': unit.name,
  });
  input.addEventListener('focus', () => input.select()); // 누르면 바로 새 숫자로 바꿔 쓸 수 있게
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '');
    setIdle(readInputs());
  });
  // 분에 90을 쓰면 칸을 벗어날 때 1시간 30분으로 정리된다
  input.addEventListener('blur', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      step(unit, e.key === 'ArrowUp' ? 1 : -1);
      input.select();
    } else if (e.key === 'Enter' && !e.isComposing) {
      input.blur();
      onMain();
    }
  });
  return input;
}

const readInputs = () => clampSeconds(UNITS.reduce((sum, u) => sum + (Number(inputs[u.key].value) || 0) * u.seconds, 0));

/** 화살표 버튼: 누르면 한 칸, 누르고 있으면 계속 (오래 누르면 더 빨리) */
function stepper(unit, dir) {
  const btn = el('button', {
    class: `tm-step ${dir > 0 ? 'up' : 'down'}`, type: 'button', 'aria-label': `${unit.name} ${dir > 0 ? '늘리기' : '줄이기'}`,
  });
  let id = null;
  const stop = () => {
    clearTimeout(id);
    id = null;
    holding = false;
  };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || btn.disabled) return;
    btn.setPointerCapture?.(e.pointerId); // 버튼 밖에서 손을 떼도 멈추게
    holding = true;
    step(unit, dir);
    let count = 0;
    const repeat = () => {
      step(unit, dir);
      count += 1;
      id = setTimeout(repeat, count > HOLD_FAST_AFTER ? HOLD_FAST_MS : HOLD_SLOW_MS);
    };
    id = setTimeout(repeat, HOLD_DELAY_MS);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) btn.addEventListener(type, stop);
  window.addEventListener('blur', stop);
  // 키보드(Enter · Space)로 누른 것만 — 마우스는 pointerdown에서 이미 바꿨다
  btn.addEventListener('click', (e) => { if (e.detail === 0) step(unit, dir); });
  steppers.push(btn);
  return btn;
}

/* ───────── 시간 바꾸기 ───────── */
function step(unit, dir) {
  if (timer.status !== 'idle') return;
  const next = timer.seconds + unit.seconds * dir;
  if (next < 0 || clampSeconds(next) === timer.seconds) return; // 30초 남았는데 분을 줄이면 0이 되지 않고 그대로
  setIdle(next);
  draw({ force: true });
}

/** 멈춘 상태의 시간 설정 — 화면은 바로, 저장은 조금 모아서 */
function setIdle(seconds) {
  timer = { ...timer, seconds: clampSeconds(seconds), doneAt: null };
  clearTimeout(saveId);
  saveId = setTimeout(() => { saveId = null; saveTimer(timer); }, SAVE_DELAY_MS);
  drawButtons();
}

function onPreset(seconds) {
  if (timer.status !== 'idle') {
    commit(addTime(timer, seconds));
    return;
  }
  setIdle(timer.seconds + seconds);
  draw({ force: true });
}

const onMain = () => commit(timer.status === 'running' ? pauseTimer(timer) : startTimer(timer));

function commit(next) {
  if (next === timer) return;
  clearTimeout(saveId);
  saveId = null;
  timer = next;
  draw({ force: true });
  saveTimer(timer);
}

/* ───────── 그리기 ───────── */
function tick() {
  if (timer.status !== 'running') return;
  draw();
  // 크롬 알람은 30초보다 짧게 · 정확한 초에 울리지 않을 수 있어서, 새 탭이 열려 있으면 끝난 순간 서비스 워커에 알린다
  if (timer.endAt <= Date.now() && askedEnd !== timer.endAt) {
    askedEnd = timer.endAt;
    chrome.runtime.sendMessage({ type: 'loa-timer-check' }).catch(() => {});
  }
}

function draw({ force = false } = {}) {
  const shown = shownSeconds(timer);
  const values = { h: Math.floor(shown / 3600), m: Math.floor((shown % 3600) / 60), s: shown % 60 };
  const idle = timer.status === 'idle';
  for (const { key } of UNITS) {
    const input = inputs[key];
    // 쓰고 있는 칸은 덮지 않는다 (화살표 · 더하기 버튼으로 바꾼 것은 덮음)
    if (force || !idle || input !== document.activeElement) input.value = pad(values[key]);
    input.readOnly = !idle;
  }
  for (const btn of steppers) btn.disabled = !idle;
  const ratio = idle || !timer.seconds ? 0 : Math.min(1, shown / timer.seconds);
  bar.style.width = `${ratio * 100}%`;
  drawButtons();
}

function drawButtons() {
  const { status, seconds, doneAt, endAt } = timer;
  const label = { idle: '시작', running: '일시정지', paused: '계속' }[status];
  if (mainBtn.textContent !== label) mainBtn.textContent = label;
  mainBtn.disabled = status === 'idle' && seconds === 0;
  resetBtn.disabled = status === 'idle' && seconds === 0;
  const text = status === 'running' ? `${formatHM(new Date(endAt))}에 알려 드려요`
    : status === 'paused' ? '잠시 멈췄어요'
      : doneAt ? `${formatHM(new Date(doneAt))}에 끝났어요`
        : '숫자를 눌러 직접 쓸 수 있어요';
  if (note.textContent !== text) note.textContent = text; // 같은 글자를 다시 넣어 화면 읽기가 되풀이되지 않게
}

/* ───────── 끝났을 때 새 탭 위쪽 알림창 (색은 지금 테마의 변수를 따라간다) ───────── */
function showAlert(t) {
  document.getElementById('timer-alert')?.remove();
  const box = el('div', { class: 'timer-alert', id: 'timer-alert', role: 'alert', popover: 'manual' },
    el('div', { class: 'timer-alert-text' },
      el('strong', {}, '⏰ 타이머 종료'),
      el('span', {}, doneMessage(t))),
    el('span', { class: 'timer-alert-time' }, formatHM(new Date(t.doneAt))),
    el('button', { class: 'timer-alert-close', type: 'button', 'aria-label': '알림 닫기', onclick: () => box.remove() }, '✕'));
  document.body.append(box);
  box.showPopover?.(); // 상세 모달이 열려 있어도 그 위에 보이게
  setTimeout(() => box.remove(), ALERT_SHOW_MS);
}
