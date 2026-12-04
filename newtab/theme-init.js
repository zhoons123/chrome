// 새 탭의 테마(라이트/다크)를 첫 화면이 그려지기 전에 정한다.
// 모듈이 아닌 일반 스크립트로 <head>에서 바로 실행해야 화면이 깜빡이지 않는다.
// 그래서 비동기인 chrome.storage 대신 동기로 읽히는 localStorage를 쓴다 (테마 선택 하나만 저장).
//
// 저장값: 'light' | 'dark' | 없음(= 기본값 라이트 모드)

(() => {
  const THEME_KEY = 'loa-newtab-theme';
  const DEFAULT_THEME = 'light'; // OS 설정과 상관없이 처음에는 라이트 모드

  const saved = () => {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  };

  document.documentElement.dataset.theme = saved() || DEFAULT_THEME;

  // newtab.js에서 쓰는 전환 함수
  window.loaTheme = {
    current: () => document.documentElement.dataset.theme,
    set(theme) {
      localStorage.setItem(THEME_KEY, theme);
      document.documentElement.dataset.theme = theme;
    },
  };
})();
