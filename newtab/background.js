// 새 탭 배경 사진 목록과 장면 고르기 (prd.md F1)
//
// 라이트 모드 = 베른, 다크 모드 = 페트라니아. 테마마다 장면(사진)이 여러 개 있다.
// 지금은 테마마다 기본 장면 하나만 쓴다. 나중에 날씨 API·시간에 따라
// setBackgroundScene(테마, 장면)을 부르면 그 사진으로 바뀐다.
//
// 첫 화면 깜빡임이 없도록 기본 장면은 newtab.css의 --bg-light-image / --bg-dark-image에도 적혀 있다.
// (기본 장면을 바꾸면 두 곳을 같이 고친다)

const IMAGE_DIR = '../images/';

/**
 * tone: 사진이 어두운지. 라이트 모드에서 어두운 사진을 쓰면 시계·날짜 글자를 밝게 바꾼다.
 * (다크 모드는 원래 밝은 글자라 tone을 따로 쓰지 않는다)
 */
export const SCENES = {
  light: {
    'clear-day': { file: '베른맑은낮.png', label: '맑은 낮', tone: 'light' },
    'cloudy-day': { file: '베른흐린낮.png', label: '흐린 낮', tone: 'light' },
    sunset: { file: '베른노을.png', label: '노을', tone: 'dark' },
    'clear-evening': { file: '베른맑은저녁.png', label: '맑은 저녁', tone: 'dark' },
    'cloudy-night': { file: '베른흐린밤.png', label: '흐린 밤', tone: 'dark' },
  },
  dark: {
    day: { file: '페트라니아낮.png', label: '낮', tone: 'dark' },
    night: { file: '페트라니아밤.png', label: '밤', tone: 'dark' },
  },
};

export const DEFAULT_SCENES = { light: 'clear-day', dark: 'night' };

/** 테마(light|dark)의 배경을 장면 id의 사진으로 바꾼다. 없는 장면이면 기본 장면 */
export function setBackgroundScene(theme, sceneId) {
  const scenes = SCENES[theme];
  if (!scenes) return;
  const id = scenes[sceneId] ? sceneId : DEFAULT_SCENES[theme];
  const scene = scenes[id];
  const root = document.documentElement;
  // 한글 파일 이름은 주소로 쓸 때 인코딩해 둔다
  root.style.setProperty(`--bg-${theme}-image`, `url("${IMAGE_DIR}${encodeURIComponent(scene.file)}")`);
  root.dataset[`${theme}Scene`] = id; // data-light-scene / data-dark-scene
  if (theme === 'light') root.dataset.lightTone = scene.tone;
}

/** 지금은 테마마다 기본 장면 (날씨 API가 생기면 여기서 장면을 고른다) */
export function setupBackground() {
  setBackgroundScene('light', DEFAULT_SCENES.light);
  setBackgroundScene('dark', DEFAULT_SCENES.dark);
}
