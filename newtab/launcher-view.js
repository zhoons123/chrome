// 위젯 런처 + 위젯 커스터마이징 창 (prd.md F20)
// - 런처 버튼: 검색창 위 · 아래의 위젯 버튼 줄을 한꺼번에 보이거나 숨긴다. 검색창 · 날씨 카드는 제자리, 열어 둔 카드도 그대로
// - 커스터마이징 창: 쓸 버튼만 체크하고, 손잡이를 끌어 순서와 줄(검색창 위 · 아래)을 바꾼다. 바로 반영 · 저장
import { KEYS, getValue, setValue } from '../lib/storage.js';
import { el } from '../lib/dom.js';

const $ = (id) => document.getElementById(id);

// sel: 옮길 요소 — 탭 복원 · 메모는 팝오버 · + 버튼이 함께 움직이게 감싼 상자째로
const ITEMS = {
  roster: { name: '원정대 숙제', sel: '.quick-btn[data-panel="panel-roster"]', panel: 'panel-roster' },
  schedule: { name: '오늘의 일정', sel: '.quick-btn[data-panel="panel-schedule"]', panel: 'panel-schedule' },
  market: { name: '거래소 시세', sel: '.quick-btn[data-panel="panel-market"]', panel: 'panel-market' },
  auction: { name: '경매장 검색', sel: '.quick-btn[data-panel="panel-auction"]', panel: 'panel-auction' },
  patch: { name: '이번 주 밸패', sel: '.quick-btn[data-panel="panel-patch"]', panel: 'panel-patch' },
  weather: { name: '날씨', sel: '#weather-toggle' },
  restore: { name: '탭 복원', sel: '.restore-wrap' },
  memo: { name: '메모', sel: '.memo-btns' },
  orbit: { name: '즐겨찾기 • 북마크', sel: '#orbit-open', fixed: true }, // 맨 아래 제자리 — 보이기만 고른다
};
const DEFAULT = { top: ['roster', 'schedule', 'market', 'auction'], bottom: ['patch', 'weather', 'restore', 'memo'], off: [] };
const ROWS = ['top', 'bottom'];

let preview = null; // 처음 안내 시연용 — setupLauncher가 채운다

/** 처음 안내(tour.js) 시연용: 저장하지 않고 커스터마이징 창만 연다 — 닫기는 돌려준 close() */
export function previewWidgetEdit() {
  return preview?.() || null;
}

export async function setupLauncher() {
  const nodes = Object.fromEntries(Object.entries(ITEMS).map(([id, item]) => [id, document.querySelector(item.sel)]));
  const rows = { top: $('quick'), bottom: document.querySelector('.below-search-row') };
  const pop = $('widget-edit');
  const lists = { top: $('we-top'), bottom: $('we-bottom') };
  const toggle = $('widget-toggle');
  const editBtn = $('widget-edit-open');

  let layout = cleanLayout(await getValue(KEYS.WIDGET_LAYOUT, null));
  let shown = !(await getValue(KEYS.WIDGET_BUTTONS_HIDDEN, false));

  /* ───── 화면에 적용 ───── */
  const applyLayout = () => {
    for (const row of ROWS) {
      const now = [...rows[row].children].filter((n) => Object.values(nodes).includes(n));
      const want = layout[row].map((id) => nodes[id]);
      if (now.length !== want.length || now.some((n, i) => n !== want[i])) rows[row].append(...want);
    }
    // hidden 대신 표시만 붙인다 — 처음 안내(tour.js) 동안에는 CSS가 모두 보여 준다
    for (const id of Object.keys(ITEMS)) nodes[id].toggleAttribute('data-unused', layout.off.includes(id));
  };
  const applyShown = () => {
    document.documentElement.classList.toggle('widgets-off', !shown);
    toggle.setAttribute('aria-pressed', String(shown));
    const label = shown ? '위젯 버튼 숨기기' : '위젯 버튼 보이기';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
  };
  const save = () => setValue(KEYS.WIDGET_LAYOUT, layout);

  const setShown = (on) => {
    shown = on;
    applyShown();
    setValue(KEYS.WIDGET_BUTTONS_HIDDEN, !on);
  };

  /* ───── 커스터마이징 창 ───── */
  const setUsed = (id, on) => {
    layout.off = on ? layout.off.filter((x) => x !== id) : [...layout.off, id];
    // 버튼이 없으면 패널을 닫을 곳도 없으므로 함께 닫는다 (알림은 그대로 온다)
    if (!on && ITEMS[id].panel) document.dispatchEvent(new CustomEvent('loa-close-panel', { detail: ITEMS[id].panel }));
    applyLayout();
    save();
    syncHead();
  };

  const itemRow = (id) => {
    const { name, fixed } = ITEMS[id];
    const box = el('input', { class: 'we-check', type: 'checkbox', 'aria-label': `${name} 버튼 보이기` });
    box.checked = !layout.off.includes(id);
    const li = el('li', { class: 'we-item', 'data-id': id },
      fixed ? null : el('button', { class: 'we-grip', type: 'button', 'aria-label': `${name} 순서 바꾸기 (↑ ↓)`, title: '끌어서 순서 바꾸기' }, '⠿'),
      el('label', { class: 'we-label' }, nodes[id].querySelector('.quick-icon')?.cloneNode(true) || el('span', { class: 'quick-icon' }, '◆'),
        el('span', { class: 'we-name' }, name), box));
    li.classList.toggle('off', !box.checked);
    box.addEventListener('change', () => { li.classList.toggle('off', !box.checked); setUsed(id, box.checked); });
    return li;
  };
  const syncHead = () => {
    const total = Object.keys(ITEMS).length;
    $('we-count').textContent = `${total - layout.off.length} / ${total}개 사용`;
    for (const row of ROWS) lists[row].classList.toggle('empty', !layout[row].length);
  };
  const draw = () => {
    for (const row of ROWS) lists[row].replaceChildren(...layout[row].map(itemRow));
    $('we-fixed').replaceChildren(itemRow('orbit'));
    syncHead();
  };

  /** 창에 보이는 차례를 그대로 실제 버튼에 옮긴다 */
  const readOrder = () => {
    for (const row of ROWS) layout[row] = [...lists[row].children].map((li) => li.dataset.id);
    applyLayout();
    syncHead();
  };

  for (const list of Object.values(lists)) {
    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.we-grip');
      if (grip && e.button === 0) startDrag(e, grip.closest('.we-item'));
    });
    list.addEventListener('keydown', (e) => {
      const grip = e.target.closest('.we-grip');
      if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      moveByKey(grip.closest('.we-item'), e.key === 'ArrowUp' ? -1 : 1);
      readOrder();
      save();
      grip.focus();
    });
  }

  /** 방향키: 줄 끝에서는 다른 줄로 넘어간다 */
  function moveByKey(li, dir) {
    const next = dir < 0 ? li.previousElementSibling : li.nextElementSibling;
    if (next) { if (dir < 0) next.before(li); else next.after(li); return; }
    if (dir < 0 && li.parentElement === lists.bottom) lists.top.append(li);
    else if (dir > 0 && li.parentElement === lists.top) lists.bottom.prepend(li);
  }

  function startDrag(e, li) {
    e.preventDefault();
    const rect = li.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    // 손에 들린 모양은 복제해 띄우고, 원래 줄은 놓일 자리를 보여 주는 빈칸으로 쓴다
    const ghost = li.cloneNode(true);
    ghost.classList.add('we-ghost');
    ghost.style.width = `${rect.width}px`;
    const follow = (ev) => { ghost.style.left = `${ev.clientX - dx}px`; ghost.style.top = `${ev.clientY - dy}px`; };
    follow(e);
    pop.append(ghost);
    li.classList.add('moving');
    document.documentElement.classList.add('we-dragging');

    const onMove = (ev) => {
      follow(ev);
      const target = nearestList(ev);
      const before = [...target.children].find((n) => {
        if (n === li) return false;
        const r = n.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      if (li.parentElement === target && li.nextElementSibling === (before || null)) return;
      target.insertBefore(li, before || null);
      readOrder();
    };
    const done = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
      ghost.remove();
      li.classList.remove('moving');
      document.documentElement.classList.remove('we-dragging');
      save();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
  }

  /** 두 목록이 좌우로 나란하므로 가로로 가까운 쪽 */
  function nearestList(e) {
    const dist = (list) => { const r = list.getBoundingClientRect(); return Math.abs(e.clientX - (r.left + r.width / 2)); };
    return dist(lists.top) <= dist(lists.bottom) ? lists.top : lists.bottom;
  }

  /** 바뀌는 버튼 줄을 가리지 않게 검색창 오른쪽에 — 자리가 모자라면 화면 안으로 */
  const place = () => {
    const box = $('search').getBoundingClientRect();
    const right = Math.max(box.right, ...ROWS.flatMap((r) => [...rows[r].children].map((n) => n.getBoundingClientRect().right)));
    const left = Math.min(right + 28, window.innerWidth - pop.offsetWidth - 16);
    const top = Math.min(box.top + box.height / 2 - pop.offsetHeight / 2, window.innerHeight - pop.offsetHeight - 96);
    pop.style.left = `${Math.max(16, left)}px`;
    pop.style.top = `${Math.max(66, top)}px`;
  };
  const openEdit = () => {
    if (!shown) setShown(true); // 바뀌는 모습이 보이게 버튼부터 꺼낸다
    draw();
    pop.hidden = false;
    place();
    editBtn.setAttribute('aria-expanded', 'true');
  };
  const closeEdit = () => {
    pop.hidden = true;
    editBtn.setAttribute('aria-expanded', 'false');
  };

  preview = () => {
    draw();
    pop.hidden = false;
    place();
    editBtn.setAttribute('aria-expanded', 'true');
    return { pop, lists, rows, nodes, close: closeEdit };
  };

  toggle.addEventListener('click', () => { closeEdit(); setShown(!shown); });
  editBtn.addEventListener('click', () => (pop.hidden ? openEdit() : closeEdit()));
  $('we-close').addEventListener('click', () => { closeEdit(); editBtn.focus(); });
  $('we-reset').addEventListener('click', () => {
    layout = cleanLayout(null);
    applyLayout();
    save();
    draw();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !e.target.closest('#widget-edit, .launcher')) closeEdit();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || pop.hidden) return;
    e.stopPropagation(); // 뒤에 열린 패널까지 닫지 않게
    closeEdit();
    editBtn.focus();
  }, true);
  window.addEventListener('resize', () => { if (!pop.hidden) place(); });

  applyLayout();
  applyShown();
}

/** 저장값에서 모르는 버튼 · 겹친 버튼을 빼고, 새로 생긴 버튼은 원래 줄 끝에 더한다 */
function cleanLayout(saved) {
  const seen = new Set();
  const pick = (ids) => (Array.isArray(ids) ? ids : []).filter((id) => {
    if (!ITEMS[id] || ITEMS[id].fixed || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const out = { top: pick(saved?.top), bottom: pick(saved?.bottom) };
  for (const row of ROWS) out[row].push(...DEFAULT[row].filter((id) => !seen.has(id)));
  out.off = (Array.isArray(saved?.off) ? saved.off : []).filter((id) => ITEMS[id]);
  return out;
}
