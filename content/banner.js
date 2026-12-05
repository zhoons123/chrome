// 보고 있는 웹페이지 위쪽에 일정 배너를 띄운다 (prd.md F4, 조건 ③ 브라우저 조작)
// 페이지 스타일과 섞이지 않도록 Shadow DOM 안에 그리고, 페이지의 기존 요소는 건드리지 않는다.
// content script는 모듈을 쓸 수 없어서 이 파일 하나로 동작한다.

(() => {
  const HOST_ID = 'loa-newtab-banner-host';

  const STYLE = `
    :host { all: initial; }
    .loa-banner {
      position: fixed; top: 16px; left: 50%; z-index: 2147483647;
      display: flex; align-items: center; gap: 14px;
      max-width: min(560px, calc(100vw - 32px));
      padding: 12px 14px 12px 18px;
      border-radius: 14px;
      background: rgba(22, 24, 40, 0.92); color: #ece6da;
      border: 1px solid rgba(227, 184, 102, 0.35);
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
      font: 500 14px/1.45 "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif;
      transform: translate(-50%, -140%); opacity: 0;
      transition: transform .45s cubic-bezier(.2,.8,.2,1), opacity .45s;
    }
    .loa-banner.loa-show { transform: translate(-50%, 0); opacity: 1; }
    .loa-text { display: grid; gap: 2px; min-width: 0; }
    .loa-title { font-weight: 700; color: #e3b866; }
    .loa-msg { color: #c9c2b4; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .loa-count { margin-left: auto; font-variant-numeric: tabular-nums; color: #e3b866; font-weight: 600; white-space: nowrap; }
    .loa-close {
      all: unset; cursor: pointer; width: 26px; height: 26px; border-radius: 8px;
      display: grid; place-items: center; color: #a9a294; font-size: 16px;
    }
    .loa-close:hover { background: rgba(255,255,255,.08); color: #fff; }
    .loa-close:focus-visible { outline: 2px solid #e3b866; }
    @media (prefers-reduced-motion: reduce) { .loa-banner { transition: none; } }
  `;

  let timer = null;

  function remove() {
    clearInterval(timer);
    document.getElementById(HOST_ID)?.remove();
  }

  function formatCountdown(ms) {
    if (ms <= 0) return '시작!';
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function show({ title, message, startAt }) {
    remove(); // 이전 배너가 있으면 바꿔 끼운다

    const host = document.createElement('div');
    host.id = HOST_ID;
    const root = host.attachShadow({ mode: 'closed' });

    const style = document.createElement('style');
    style.textContent = STYLE;

    const box = document.createElement('div');
    box.className = 'loa-banner';
    box.setAttribute('role', 'status');

    const text = document.createElement('div');
    text.className = 'loa-text';
    const t = document.createElement('span');
    t.className = 'loa-title';
    t.textContent = title;
    const m = document.createElement('span');
    m.className = 'loa-msg';
    m.textContent = message;
    text.append(t, m);

    const count = document.createElement('span');
    count.className = 'loa-count';

    const close = document.createElement('button');
    close.className = 'loa-close';
    close.setAttribute('aria-label', '배너 닫기');
    close.textContent = '✕';
    close.addEventListener('click', remove);

    box.append(text, count, close);
    root.append(style, box);
    document.documentElement.append(host);
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('loa-show')));

    // 남은 시간을 1초마다 줄이고, 시작 시각이 되면 배너를 치운다
    const tick = () => {
      const left = startAt - Date.now();
      count.textContent = formatCountdown(left);
      if (left <= -3000) remove();
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'loa-banner') show(msg);
  });
})();
