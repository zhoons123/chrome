// 새 탭을 열 때 성문이 열리는 효과를 보여 줄지 첫 화면이 그려지기 전에 정한다 (prd.md F1).
// theme-init.js와 같은 이유로 모듈이 아닌 일반 스크립트이고, 동기로 읽히는 localStorage를 쓴다.
// 보여 주기로 하면 <html data-door>를 붙이고, CSS(newtab.css "문 열림 효과")가 애니메이션을 맡는다.
//
// 저장값
//   loa-newtab-door      : 'daily'(하루 첫 새 탭만, 기본) | 'always'(새 탭마다) | 'off'(끄기) — 옵션 화면에서 바꿈
//   loa-newtab-door-day  : 마지막으로 보여 준 로아 날짜 ('2026-12-05' 형태, 06:00 KST에 하루가 바뀜)

(() => {
  const MODE_KEY = 'loa-newtab-door';
  const DAY_KEY = 'loa-newtab-door-day';
  const DURATION_MS = 1900; // CSS의 문 열림 + 배경 확대가 끝나는 시각과 맞춘다

  // KST 06:00 기준 날짜 — 자정이 아니라 게임의 하루가 바뀔 때 다시 보여 준다
  const KST_SHIFT_MS = (9 - 6) * 60 * 60 * 1000;
  const today = new Date(Date.now() + KST_SHIFT_MS).toISOString().slice(0, 10);

  const CLOSE_MS = 650;     // 테마 전환 때 문이 닫히는 시간 (CSS door-close-*)
  const REOPEN_MS = 1900;   // 다시 열려서 문 층이 사라질 때까지 (CSS --dd 0.1초 + 배경 확대 1.9초)

  const root = document.documentElement;
  const mode = () => localStorage.getItem(MODE_KEY) || 'daily';
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // newtab.js의 테마 전환 버튼이 쓴다: 문을 닫고 → 닫힌 사이에 change()로 테마를 바꾸고 → 다시 연다 (prd.md F1)
  // 효과를 끈 경우 · 움직임 줄이기 · 이미 문이 움직이는 중이면 바로 change()만 한다
  window.loaDoor = {
    async transition(change) {
      if (mode() === 'off' || reduced() || root.dataset.door) {
        change();
        return;
      }
      root.dataset.door = 'closing';
      await wait(CLOSE_MS);
      change();
      root.dataset.door = 'reopening';
      await wait(REOPEN_MS);
      if (root.dataset.door === 'reopening') delete root.dataset.door;
    },
  };

  const play = !reduced() && (mode() === 'always' || (mode() === 'daily' && localStorage.getItem(DAY_KEY) !== today));
  if (!play) return;

  localStorage.setItem(DAY_KEY, today);
  root.dataset.door = 'opening';

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    delete root.dataset.door;
    window.removeEventListener('pointerdown', finish, true);
  };
  // 클릭하면 바로 건너뛴다 (새 탭은 주소창이 키 입력을 가져가므로 키보드 건너뛰기는 두지 않음)
  window.addEventListener('pointerdown', finish, true);
  setTimeout(finish, DURATION_MS);
})();
