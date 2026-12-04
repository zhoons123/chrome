// 새 탭의 테마(라이트/다크)를 첫 화면이 그려지기 전에 정한다.
// 모듈이 아닌 일반 스크립트로 <head>에서 바로 실행해야 화면이 깜빡이지 않는다.
// 그래서 비동기인 chrome.storage 대신 동기로 읽히는 localStorage를 쓴다 (테마 선택 하나만 저장).
//
// 저장값: 'light' | 'dark' | 없음(= OS 설정을 따름)

(() => {
  const THEME_KEY = 'loa-newtab-theme';
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const saved = () => {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  };
  const resolve = () => saved() || (media.matches ? 'dark' : 'light');

  document.documentElement.dataset.theme = resolve();

  // 직접 고르지 않았다면 OS 테마가 바뀔 때 따라간다
  media.addEventListener('change', () => {
    if (!saved()) document.documentElement.dataset.theme = resolve();
  });

  // newtab.js에서 쓰는 전환 함수
  window.loaTheme = {
    current: () => document.documentElement.dataset.theme,
    set(theme) {
      localStorage.setItem(THEME_KEY, theme);
      document.documentElement.dataset.theme = theme;
    },
  };
})();
