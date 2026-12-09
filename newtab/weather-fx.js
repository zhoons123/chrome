// 배경 사진 위에 얹는 날씨 효과 (prd.md F1 "배경 장면 규칙")
// 이슬비 · 비 · 뇌우 · 눈은 canvas에 입자로 그리고, 안개는 CSS 층(.fx-fog)으로, 번개는 CSS 번쩍임(.fx-flash)으로 한다.
// 맑음 · 구름 조금 · 흐림은 효과 없음. 움직임 줄이기 설정이면 아무것도 그리지 않는다.
// 기본 테마에서만 그린다 — 다른 테마(영지방명록 · 지역 테마)는 날씨 효과 없음 (사용자 결정, 2026-12-10)

const PRESETS = {
  // density: 화면 너비 몇 px마다 입자 하나 · speed: 초당 px · len: 빗줄기 길이 · slant: 바람에 기운 정도
  drizzle: { kind: 'rain', density: 16, speed: [380, 480], len: [7, 11], width: 1, alpha: 0.32, slant: 0.12 },
  rain: { kind: 'rain', density: 6, speed: [780, 980], len: [14, 22], width: 1.2, alpha: 0.42, slant: 0.16 },
  thunder: { kind: 'rain', density: 4.5, speed: [880, 1100], len: [16, 26], width: 1.3, alpha: 0.48, slant: 0.22 },
  snow: { kind: 'snow', density: 11, speed: [35, 75], size: [1.4, 3.4], alpha: 0.9 },
};

const MAX_DPR = 2; // 고해상도 화면에서도 입자 그리는 비용을 묶어 둔다

let current = null;
let wanted = null; // 날씨가 정한 효과 — 테마가 기본으로 돌아오면 이걸 다시 켠다
let watching = false;
let raf = 0;
let particles = [];
let lastTime = 0;
let flashTimer = 0;
let canvas;
let ctx;

const rand = ([a, b]) => a + Math.random() * (b - a);

/** 'drizzle' | 'rain' | 'thunder' | 'snow' | 'fog' | null */
export function setWeatherEffect(effect) {
  wanted = effect || null;
  watchSkin();
  apply();
}

/** 기본 테마 + 움직임 줄이기가 아닐 때만 효과를 켠다 */
function apply() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const defaultSkin = (document.documentElement.dataset.skin || 'default') === 'default';
  const next = reduced || !defaultSkin ? null : wanted;
  if (next === current) return;
  current = next;
  document.documentElement.dataset.weatherFx = current || 'none'; // 안개 층은 CSS가 이 값을 보고 켠다
  stop();
  if (PRESETS[current]) start(PRESETS[current]);
}

/** 테마를 바꾸면 효과를 끄거나 다시 켠다 (그리지 않는 동안은 애니메이션도 멈춤) */
function watchSkin() {
  if (watching) return;
  watching = true;
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
}

function start(preset) {
  canvas = document.getElementById('weather-fx');
  ctx = canvas.getContext('2d');
  resize(preset);
  window.addEventListener('resize', onResize);
  lastTime = performance.now();
  raf = requestAnimationFrame((t) => frame(t, preset));
  if (current === 'thunder') scheduleFlash();
}

function stop() {
  cancelAnimationFrame(raf);
  clearTimeout(flashTimer);
  window.removeEventListener('resize', onResize);
  particles = [];
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function onResize() {
  if (PRESETS[current]) resize(PRESETS[current]);
}

function resize(preset) {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const count = Math.round(window.innerWidth / preset.density);
  particles = Array.from({ length: count }, () => spawn(preset, true));
}

/** 입자 하나 — anywhere면 화면 어디서나(처음), 아니면 화면 위쪽 바깥에서 */
function spawn(preset, anywhere = false) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const p = {
    x: Math.random() * (w + 200) - 100,
    y: anywhere ? Math.random() * h : -30 - Math.random() * 60,
    speed: rand(preset.speed),
  };
  if (preset.kind === 'rain') p.len = rand(preset.len);
  else {
    p.size = rand(preset.size);
    p.phase = Math.random() * Math.PI * 2; // 눈송이가 좌우로 흔들리는 시작점
  }
  return p;
}

function frame(time, preset) {
  const dt = Math.min((time - lastTime) / 1000, 0.05); // 탭을 오래 비웠다 돌아와도 한 번에 튀지 않게
  lastTime = time;
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);
  if (preset.kind === 'rain') drawRain(preset, dt, h);
  else drawSnow(preset, dt, time, h);
  raf = requestAnimationFrame((t) => frame(t, preset));
}

function drawRain(preset, dt, h) {
  const dark = document.documentElement.dataset.theme === 'dark';
  // 밝은 하늘에서는 흰 빗줄기가 안 보여서 라이트 모드는 푸른 회색
  ctx.strokeStyle = dark ? `rgba(205, 218, 238, ${preset.alpha})` : `rgba(70, 92, 125, ${preset.alpha})`;
  ctx.lineWidth = preset.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const dy = p.speed * dt;
    p.y += dy;
    p.x += dy * preset.slant;
    if (p.y - p.len > h) {
      particles[i] = spawn(preset);
      continue;
    }
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.len * preset.slant, p.y - p.len);
  }
  ctx.stroke();
}

function drawSnow(preset, dt, time, h) {
  ctx.fillStyle = `rgba(255, 255, 255, ${preset.alpha})`;
  ctx.shadowColor = 'rgba(60, 70, 90, 0.35)'; // 밝은 하늘에서도 눈송이 테두리가 보이게
  ctx.shadowBlur = 2;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.y += p.speed * dt;
    p.x += Math.sin(time / 1300 + p.phase) * 18 * dt;
    if (p.y - p.size > h) {
      particles[i] = spawn(preset);
      continue;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

/** 뇌우: 6~14초마다 한 번 화면이 번쩍 */
function scheduleFlash() {
  flashTimer = setTimeout(() => {
    const flash = document.getElementById('fx-flash');
    flash.classList.remove('on');
    void flash.offsetWidth; // 같은 애니메이션을 다시 시작하려고 한 번 그리게 한다
    flash.classList.add('on');
    if (current === 'thunder') scheduleFlash();
  }, 6000 + Math.random() * 8000);
}
