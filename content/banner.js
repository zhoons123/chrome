// 보고 있는 웹페이지 위쪽에 일정 배너를 띄운다 (prd.md F4, 조건 ③ 브라우저 조작)
// 거래소 목표가 도달(prd.md F11)도 같은 상자에 카드로 — 남은 시간 대신 현재 최저가, X로 닫거나 30초 뒤 사라짐
// 타이머 종료(prd.md F19)도 같은 카드로 — 맨 위에, 남은 시간 대신 끝난 시각
// 페이지 스타일과 섞이지 않도록 Shadow DOM 안에 그리고, 페이지의 기존 요소는 건드리지 않는다.
// content script는 모듈을 쓸 수 없어서 이 파일 하나로 동작한다.

(() => {
  const HOST_ID = 'loa-newtab-banner-host';

  const STYLE = `
    :host { all: initial; }
    /* 일정이 겹치면(예: 모험섬 · 카오스게이트) 카드가 위에서부터 차례로 쌓인다 */
    .loa-stack {
      /* 좌우를 화면 끝까지 잡아야 카드가 좁게 접히지 않는다 (가운데 정렬은 align-items) */
      position: fixed; top: 16px; left: 16px; right: 16px; z-index: 2147483647;
      display: flex; flex-direction: column; align-items: center; gap: 10px;
      pointer-events: none;
    }
    .loa-banner {
      pointer-events: auto;
      display: flex; align-items: center; gap: 14px;
      max-width: min(560px, calc(100vw - 32px));
      padding: 12px 14px 12px 18px;
      border-radius: 14px;
      background: rgba(15, 16, 20, 0.94); color: #eee8db; /* Obsidian Black (prd.md 4.1) */
      border: 1px solid rgba(215, 192, 143, 0.4);  /* Champagne Gold */
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
      font: 500 14px/1.45 "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif;
      transform: translateY(-140%); opacity: 0;
      transition: transform .45s cubic-bezier(.2,.8,.2,1), opacity .45s;
    }
    .loa-banner.loa-show { transform: none; opacity: 1; }
    .loa-text { display: grid; gap: 2px; min-width: 0; }
    .loa-title { font-weight: 700; color: #d7c08f; }
    .loa-msg { color: #b9bdc6; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .loa-count { margin-left: auto; font-variant-numeric: tabular-nums; color: #d7c08f; font-weight: 600; white-space: nowrap; }
    .loa-close {
      all: unset; cursor: pointer; width: 26px; height: 26px; border-radius: 8px;
      display: grid; place-items: center; color: #a9a294; font-size: 16px;
    }
    .loa-close:hover { background: rgba(255,255,255,.08); color: #fff; }
    .loa-close:focus-visible { outline: 2px solid #d7c08f; }
    @media (prefers-reduced-motion: reduce) { .loa-banner { transition: none; } }
  `;

  // 카드마다 따로 세는 타이머 (키 = 종류|시작 시각, 거래소는 market|품목|방향|가격, 타이머는 timer|끝난 시각)
  const timers = new Map();
  const MARKET_SHOW_MS = 30 * 1000; // 거래소 · 타이머 카드는 시작 시각이 없어 이만큼 보이다 사라진다
  let stack = null;

  /** 배너들을 담는 Shadow DOM 상자 — 처음 카드가 뜰 때 한 번만 만든다 */
  function ensureStack() {
    if (stack?.isConnected) return stack;
    const host = document.createElement('div');
    host.id = HOST_ID;
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    stack = document.createElement('div');
    stack.className = 'loa-stack';
    root.append(style, stack);
    document.documentElement.append(host);
    return stack;
  }

  /** 카드 하나를 치우고, 남은 카드가 없으면 상자까지 지워 페이지에 아무것도 남기지 않는다 */
  function remove(key) {
    clearInterval(timers.get(key));
    clearTimeout(timers.get(key));
    timers.delete(key);
    [...(stack?.children || [])].find((c) => c.dataset.key === key)?.remove();
    if (stack && !stack.children.length) {
      document.getElementById(HOST_ID)?.remove();
      stack = null;
    }
  }

  function formatCountdown(ms) {
    if (ms <= 0) return '시작!';
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function show({ kind, key, title, message, startAt, side }) {
    key = key || title;
    const market = kind === 'market';
    const timer = kind === 'timer';
    // 거래소 카드는 시작 시각이 없으니 일정 카드들 밑에 놓는다
    if (market) startAt = Infinity;
    if (timer) startAt = 0; // 방금 끝난 것이라 맨 위에
    remove(key); // 같은 일정이 다시 오면 그 카드만 바꿔 끼운다 (다른 일정 카드는 그대로)
    const parent = ensureStack();

    const box = document.createElement('div');
    box.className = 'loa-banner';
    box.dataset.key = key;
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
    close.addEventListener('click', () => remove(key));

    box.append(text, count, close);
    // 시작이 빠른 일정이 위에 오도록 자리를 찾아 넣는다
    box.dataset.start = String(startAt);
    const after = [...parent.children].find((c) => Number(c.dataset.start) > startAt);
    parent.insertBefore(box, after || null);
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('loa-show')));

    if (market || timer) {
      count.textContent = side || '';
      timers.set(key, setTimeout(() => remove(key), MARKET_SHOW_MS));
      return;
    }

    // 남은 시간을 1초마다 줄이고, 시작 시각이 되면 그 카드만 치운다
    const tick = () => {
      const left = startAt - Date.now();
      count.textContent = formatCountdown(left);
      if (left <= -3000) remove(key);
    };
    tick();
    timers.set(key, setInterval(tick, 1000));
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'loa-banner') show(msg);
  });
})();
