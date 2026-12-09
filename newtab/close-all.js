// 모두 닫기 · 다시 열기 (prd.md 4장, 사용자 결정 2026-12-10): 오른쪽 아래 설정 버튼 왼쪽 버튼
// - 모두 닫기: 지금 떠 있는 카드(패널 · 메모 · 날씨 위젯)와 자리를 기억해 두고 'loa-close-all'을 보낸다
// - 다시 열기: 닫은 뒤 한 번 더 누르면 기억해 둔 그대로 'loa-reopen-all'을 보낸다
// 닫고 여는 일은 panels.js · memo.js · weather-view.js가 각자 자기 규칙대로 한다 — 여기서는 저장 값을 건드리지 않는다.
// 기억은 이 새 탭에서만 (다른 새 탭 · 새로 연 새 탭에는 없음)

const MODES = {
  close: { label: '모두 닫기', aria: '떠 있는 카드 모두 닫기', icon: 'close' },
  reopen: { label: '다시 열기', aria: '닫았던 카드 다시 열기', icon: 'reopen' },
};

/** 지금 떠 있는 카드 (메모 카드도 .panel이다) */
const openCards = () => [...document.querySelectorAll('.panel.open')];
const weatherOn = () => Boolean(document.querySelector('#weather:not(.off)'));
const anyOpen = () => openCards().length > 0 || weatherOn();

/** 닫기 전 모습: 패널 · 메모는 id와 화면 위치, 날씨는 켜져 있었는지 */
function snapshot() {
  // 화면 위치는 offsetLeft/Top으로 — 등장 효과(transform)가 도는 중이어도 실제 자리를 잰다 (fixed라 창 기준)
  const where = (el) => ({ left: el.offsetLeft, top: el.offsetTop });
  const cards = openCards();
  return {
    // 앞에 보이던 카드가 마지막에 열리도록(= 맨 앞) 지금 쌓인 순서대로
    panels: cards.filter((c) => !c.dataset.memoId).sort(byZ).map((c) => ({ id: c.id, ...where(c) })),
    memos: cards.filter((c) => c.dataset.memoId).sort(byZ).map((c) => ({ id: c.dataset.memoId, ...where(c) })),
    weather: weatherOn(),
  };
}
const byZ = (a, b) => (Number(getComputedStyle(a).zIndex) || 0) - (Number(getComputedStyle(b).zIndex) || 0);

export function setupCloseAll() {
  const btn = document.getElementById('close-all');
  if (!btn) return;
  const icons = {
    close: btn.querySelector('.ca-icon-close'),
    reopen: btn.querySelector('.ca-icon-reopen'),
  };
  let saved = null; // 모두 닫기로 닫은 카드들 — 있으면 버튼은 "다시 열기"
  let busy = false; // 우리가 닫고 여는 동안은 "직접 열었다"로 보지 않는다

  const sync = () => {
    if (busy) return;
    if (saved && anyOpen()) saved = null; // 그사이 직접 연 카드가 있으면 다시 열기는 없앤다
    const mode = saved ? 'reopen' : 'close';
    const m = MODES[mode];
    btn.dataset.mode = mode;
    btn.dataset.label = m.label;
    btn.setAttribute('aria-label', m.aria);
    // SVG에는 .hidden 속성이 없어서(HTML 요소만) 속성 자체를 붙였다 뗀다
    icons.close.toggleAttribute('hidden', mode !== 'close');
    icons.reopen.toggleAttribute('hidden', mode !== 'reopen');
    const idle = mode === 'close' && !anyOpen();
    btn.setAttribute('aria-disabled', String(idle));
    btn.title = idle ? '닫을 카드가 없어요' : m.aria;
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation(); // 바깥 클릭으로 보는 다른 닫기 처리와 겹치지 않게
    busy = true;
    if (saved) {
      const detail = saved;
      saved = null;
      document.dispatchEvent(new CustomEvent('loa-reopen-all', { detail }));
    } else if (anyOpen()) {
      saved = snapshot();
      document.dispatchEvent(new CustomEvent('loa-close-all'));
    }
    busy = false;
    sync();
  });

  // 패널 · 메모 · 날씨가 열리고 닫힐 때마다 버튼 모양을 맞춘다 (메모 카드는 나중에 생기므로 body 전체를 지켜봄)
  new MutationObserver(sync).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
  sync();
}
