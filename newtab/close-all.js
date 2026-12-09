// 모두 닫기 (prd.md 4장, 사용자 결정 2026-12-10): 오른쪽 아래 설정 버튼 왼쪽 버튼
// 누르면 'loa-close-all' 이벤트만 보낸다 — 패널(panels.js) · 메모(memo.js) · 날씨 위젯(weather-view.js)이
// 각자 자기 규칙(6시 X 버튼으로 끈 것과 같음)대로 닫는다. 그래서 여기서는 저장 값을 직접 건드리지 않는다.

/** 지금 화면에 떠 있는 카드가 하나라도 있는지 */
const anyOpen = () => Boolean(document.querySelector('.panel.open, #weather:not(.off)'));

export function setupCloseAll() {
  const btn = document.getElementById('close-all');
  if (!btn) return;

  const sync = () => {
    const on = anyOpen();
    btn.setAttribute('aria-disabled', String(!on));
    btn.title = on ? '떠 있는 카드 모두 닫기' : '닫을 카드가 없어요';
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation(); // 바깥 클릭으로 보는 다른 닫기 처리와 겹치지 않게 (어차피 모두 닫음)
    if (!anyOpen()) return;
    document.dispatchEvent(new CustomEvent('loa-close-all'));
    sync();
  });

  // 패널 · 메모 · 날씨가 열리고 닫힐 때마다 버튼 모양을 맞춘다 (메모 카드는 나중에 생기므로 body 전체를 지켜봄)
  new MutationObserver(sync).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
  sync();
}
