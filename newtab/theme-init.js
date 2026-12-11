// 새 탭의 테마(라이트/다크)를 첫 화면이 그려지기 전에 정한다.
// 모듈이 아닌 일반 스크립트로 <head>에서 바로 실행해야 화면이 깜빡이지 않는다.
// 그래서 비동기인 chrome.storage 대신 동기로 읽히는 localStorage를 쓴다 (테마 선택 하나만 저장).
//
// 저장값: 'light' | 'dark' | 없음(= 기본값 라이트 모드)
// 테마(prd.md F14)도 같은 이유로 여기서 정한다: 'default'(기본 테마) | 'guestbook'(영지방명록)
// 영지방명록은 밝은 화면 하나뿐이라 그동안 data-theme은 light로 두고, 기본 테마의 라이트/다크 선택은 따로 남겨 둔다
// 랜덤 테마(사용자 결정, 2026-12-11): 'loa-newtab-random' = { on, picks } — 켜져 있으면 고른 테마 중 하나를 같은 확률로 뽑아
// 이 새 탭에만 적용한다(저장한 테마는 그대로). 기본 테마가 뽑히면 라이트 · 다크도 반반

(() => {
  const THEME_KEY = 'loa-newtab-theme';
  const DEFAULT_THEME = 'light'; // OS 설정과 상관없이 처음에는 라이트 모드
  const SKIN_KEY = 'loa-newtab-skin';
  const SKINS = ['default', 'guestbook', 'kurzan', 'requiem', 'kadan', 'belionar', 'kadarum', 'rimlake'];
  // 테마가 정하는 라이트/다크 — 영지방명록은 밝은 양피지, 쿠르잔 · 레퀴엠 · 카단&카멘은 어두운 사진이라 다크, 벨리오나르 · 카다룸 · 림레이크는 밝은 낮 풍경이라 라이트 디자인 (기본 테마만 사용자가 고름)
  const SKIN_THEME = { guestbook: 'light', kurzan: 'dark', requiem: 'dark', kadan: 'dark', belionar: 'light', kadarum: 'light', rimlake: 'light' };

  const RANDOM_KEY = 'loa-newtab-random';

  /** 랜덤 테마 설정 — 깨졌거나 없으면 꺼짐 · 고른 테마 없음 */
  const readRandom = () => {
    try {
      const r = JSON.parse(localStorage.getItem(RANDOM_KEY) || 'null');
      const picks = Array.isArray(r?.picks) ? SKINS.filter((id) => r.picks.includes(id)) : [];
      return { on: Boolean(r?.on) && picks.length > 0, picks };
    } catch {
      return { on: false, picks: [] };
    }
  };

  // 이 탭에서 뽑힌 테마 · 모드 (저장하지 않음). 사용자가 테마를 직접 고르면 지운다
  let tabSkin = null;
  let tabTheme = null;
  const random = readRandom();
  if (random.on) {
    tabSkin = random.picks[Math.floor(Math.random() * random.picks.length)];
    if (tabSkin === 'default') tabTheme = Math.random() < 0.5 ? 'light' : 'dark';
  }

  const saved = () => {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  };

  const savedSkin = () => {
    const v = localStorage.getItem(SKIN_KEY);
    return SKINS.includes(v) ? v : 'default';
  };
  const apply = () => {
    const skin = tabSkin || savedSkin();
    document.documentElement.dataset.skin = skin;
    document.documentElement.dataset.theme = SKIN_THEME[skin] || tabTheme || saved() || DEFAULT_THEME;
  };
  apply();

  // 지난번에 시간대·날씨로 고른 배경 장면을 첫 화면 전에 넣는다 (newtab/background.js가 저장)
  // 없거나 깨졌으면 newtab.css의 기본 장면이 그대로 쓰인다
  try {
    const scenes = JSON.parse(localStorage.getItem('loa-newtab-scenes') || 'null');
    const root = document.documentElement;
    // 배경 사진을 PNG → WebP로 바꾸기 전(2026-12-11)에 저장된 이름(bern-sunset.png)은 같은 이름의 .webp로 이어 받는다
    const url = (file) => `url("../images/${encodeURIComponent(file.replace(/\.png$/, '.webp'))}")`;
    // 사진 이름을 영문으로 바꾸기 전(예: 베른맑은낮.png)에 저장된 값은 없는 파일이라 건너뛴다
    // — 기본 장면으로 그리고, background.js가 곧 새 이름으로 다시 저장한다
    const ok = (file) => typeof file === 'string' && /^[a-z0-9-]+\.(png|webp)$/.test(file);
    if (ok(scenes?.light?.file)) {
      root.style.setProperty('--bg-light-image', url(scenes.light.file));
      root.dataset.lightTone = scenes.light.tone === 'dark' ? 'dark' : 'light';
    }
    if (ok(scenes?.dark?.file)) root.style.setProperty('--bg-dark-image', url(scenes.dark.file));
  } catch {
    // 저장값이 깨져도 첫 화면은 기본 장면으로 그린다
  }

  // newtab.js에서 쓰는 전환 함수
  window.loaTheme = {
    current: () => document.documentElement.dataset.theme,
    set(theme) {
      localStorage.setItem(THEME_KEY, theme);
      tabTheme = null; // 모드 전환 버튼으로 고르면 그 값을 따른다
      apply();
    },
    skins: SKINS,
    skin: () => document.documentElement.dataset.skin,
    setSkin(skin) {
      if (!SKINS.includes(skin)) return;
      localStorage.setItem(SKIN_KEY, skin);
      tabSkin = null; // 직접 고른 테마가 이긴다 (랜덤은 다음 새 탭부터 다시)
      tabTheme = null;
      apply();
    },
    random: readRandom,
    /** 랜덤 테마 켜기 · 끄기 — 고른 테마 목록은 꺼도 기억한다 (다음에 설정을 열면 그대로 체크) */
    setRandom({ on, picks }) {
      const list = SKINS.filter((id) => picks.includes(id));
      localStorage.setItem(RANDOM_KEY, JSON.stringify({ on: Boolean(on) && list.length > 0, picks: list }));
    },
  };
})();
