// 새 탭 배경 사진 목록과 장면 고르기 (prd.md F1 "배경 장면 규칙")
//
// 라이트 모드 = 베른, 다크 모드 = 페트라니아. 테마마다 장면(사진)이 여러 개 있다.
// 시간대 · 날씨로 장면을 고르는 계산은 lib/scene.js, 여기서는 고른 장면을 화면에 적용한다.
//
// 첫 화면 깜빡임 방지: 마지막으로 적용한 장면을 localStorage(loa-newtab-scenes)에 두고
// theme-init.js가 첫 화면 전에 그 사진을 넣는다. 처음 설치했을 때는 newtab.css의
// --bg-light-image / --bg-dark-image(기본 장면)가 쓰인다 — 기본 장면을 바꾸면 두 곳을 같이 고친다.

import { KEYS } from '../lib/storage.js';
import { getCachedWeather } from '../lib/data.js';
import { pickScene } from '../lib/scene.js';
import { setWeatherEffect } from './weather-fx.js';

const IMAGE_DIR = '../images/';
const SCENE_MEMORY_KEY = 'loa-newtab-scenes'; // theme-init.js와 같은 이름
const RECHECK_MS = 60 * 1000; // 시간대가 바뀌었는지 1분마다 확인

/**
 * tone: 사진이 어두운지. 라이트 모드에서 어두운 사진을 쓰면 검색 안내·바로가기 글자를 밝게 바꾼다.
 * (다크 모드는 원래 밝은 글자라 tone을 따로 쓰지 않는다)
 */
export const SCENES = {
  light: {
    'clear-day': { file: 'bern-clear-day.webp', label: '맑은 낮', tone: 'light' },
    'cloudy-day': { file: 'bern-cloudy-day.webp', label: '흐린 낮', tone: 'light' },
    sunset: { file: 'bern-sunset.webp', label: '노을', tone: 'dark' },
    'clear-evening': { file: 'bern-clear-evening.webp', label: '맑은 저녁', tone: 'dark' },
    'cloudy-night': { file: 'bern-cloudy-night.webp', label: '흐린 밤', tone: 'dark' },
  },
  dark: {
    day: { file: 'petrania-day.webp', label: '낮', tone: 'dark' },
    night: { file: 'petrania-night.webp', label: '밤', tone: 'dark' },
  },
};

export const DEFAULT_SCENES = { light: 'clear-day', dark: 'night' };

const imageUrl = (file) => `url("${IMAGE_DIR}${encodeURIComponent(file)}")`;

/** 테마(light|dark)의 배경을 장면 id의 사진으로 바꾼다. 없는 장면이면 기본 장면 */
export function setBackgroundScene(theme, sceneId) {
  const scenes = SCENES[theme];
  if (!scenes) return;
  const id = scenes[sceneId] ? sceneId : DEFAULT_SCENES[theme];
  const scene = scenes[id];
  const root = document.documentElement;
  root.style.setProperty(`--bg-${theme}-image`, imageUrl(scene.file));
  root.dataset[`${theme}Scene`] = id; // data-light-scene / data-dark-scene
  if (theme === 'light') root.dataset.lightTone = scene.tone;
}

/** 사진을 미리 받아 둔다 — 받은 뒤에 바꾸면 바뀌는 순간 빈 화면이 보이지 않는다 */
function preload(theme, sceneId) {
  const scene = SCENES[theme][sceneId];
  if (!scene) return Promise.resolve();
  const img = new Image();
  img.src = `${IMAGE_DIR}${encodeURIComponent(scene.file)}`;
  return img.decode().catch(() => {}); // 실패해도 바꾸기는 한다 (대체 배경색이 깔려 있음)
}

/** 다음 새 탭의 첫 화면에 쓰도록 기억 (theme-init.js가 읽음) */
function remember(scene) {
  localStorage.setItem(SCENE_MEMORY_KEY, JSON.stringify({
    light: { file: SCENES.light[scene.light].file, tone: SCENES.light[scene.light].tone, id: scene.light },
    dark: { file: SCENES.dark[scene.dark].file, id: scene.dark },
  }));
}

let applied = { light: null, dark: null };

/** 저장된 날씨와 지금 시각으로 장면을 골라 적용 (바뀐 것만) */
async function applyScene() {
  const weather = (await getCachedWeather())?.data || null;
  const scene = pickScene(weather, new Date());
  for (const theme of ['light', 'dark']) {
    if (applied[theme] === scene[theme]) continue;
    // 첫 적용은 theme-init.js가 이미 같은 사진을 넣었을 수 있어 기다리지 않는다
    if (applied[theme] !== null) await preload(theme, scene[theme]);
    setBackgroundScene(theme, scene[theme]);
    applied[theme] = scene[theme];
  }
  remember(scene);
  setWeatherEffect(scene.effect);
}

export function setupBackground() {
  applyScene();
  setInterval(applyScene, RECHECK_MS);
  chrome.storage.onChanged.addListener((changes, area) => {
    // 날씨를 새로 받았거나 지역이 바뀌면 바로 다시 고른다
    if (area === 'local' && changes[KEYS.CACHE_WEATHER]) applyScene();
  });
}
