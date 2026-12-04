// 라이트 모드 배경의 하루 흐름 (prd.md F1): 낮 → 노을 → 짙은 남색 밤(성 창문에 불) → 새벽 → 낮
// 다크 모드는 다크 사진이 위를 덮고 있으므로 영향이 없다.
//
// 시간(KST)에 따라 두 값을 0~1로 계산해 CSS 변수로 넘긴다.
//   --dusk  : 노을빛 (주황·분홍 덧칠의 진하기)
//   --night : 밤 (남색 덧칠의 진하기, 창문 불빛)
// 실제 색은 newtab.css의 .sky-dusk / .sky-night / .window-light가 그린다.

import { kstParts } from '../lib/time.js';

const UPDATE_MS = 60 * 1000; // 1분마다 조금씩 바뀐다 — 변화가 눈에 띄지 않게 부드럽게

/** "HH:MM" → 하루 중 몇 분째 */
const at = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** a~b 사이에서 0→1로 부드럽게 (앞뒤가 완만한 곡선) */
function ramp(minute, a, b) {
  const t = Math.min(1, Math.max(0, (minute - at(a)) / (at(b) - at(a))));
  return t * t * (3 - 2 * t);
}

/**
 * 하루 시간표 (KST)
 *   ~16:30 낮 · 16:30~17:45 노을이 짙어짐 · 17:45~19:30 어두워짐(노을은 19:15까지 사라짐)
 *   19:30~04:30 밤 · 04:30~06:15 밝아짐 (05:00~06:30 옅은 새벽빛)
 */
export function skyAt(date = new Date()) {
  const { hour, minute } = kstParts(date);
  const m = hour * 60 + minute;

  const dusk = Math.max(
    ramp(m, '16:30', '17:45') * (1 - ramp(m, '18:15', '19:15')), // 저녁 노을
    0.55 * ramp(m, '05:00', '05:40') * (1 - ramp(m, '05:40', '06:30')), // 새벽빛
  );
  const night = Math.max(
    ramp(m, '17:45', '19:30'), // 저녁: 어두워짐
    1 - ramp(m, '04:30', '06:15'), // 새벽: 밝아짐
  );
  return { dusk, night };
}

export function applySky(date = new Date()) {
  const { dusk, night } = skyAt(date);
  const root = document.documentElement;
  root.style.setProperty('--dusk', dusk.toFixed(3));
  root.style.setProperty('--night', night.toFixed(3));
  // 하늘이 어두워지면 시계·날짜 글자를 밝은 색으로 (라이트 모드일 때만 CSS가 적용)
  root.dataset.sky = night >= 0.5 ? 'night' : 'day';

  // 창문마다 불이 켜지는 시점을 조금씩 다르게 — 하나둘씩 켜지는 느낌
  for (const win of document.querySelectorAll('.window-light')) {
    win.classList.toggle('on', night >= Number(win.dataset.on));
  }
}

export function startSky() {
  applySky();
  // 첫 화면은 바로 그리고, 그 뒤 변화부터 부드럽게 (열 때마다 낮→밤으로 바뀌는 게 보이지 않게)
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('sky-ready')));
  setInterval(applySky, UPDATE_MS);
}
