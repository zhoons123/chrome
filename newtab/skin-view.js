// 테마 고르기 (prd.md F14): 오른쪽 아래 설정과 모드 전환 사이의 버튼 → 위로 뜨는 작은 창에서 테마를 고른다
// 테마 값 자체는 theme-init.js(window.loaTheme)가 localStorage에 두고 첫 화면 전에 적용한다 (깜빡임 방지)
// 오른쪽 위 "랜덤테마설정" → 테마마다 체크박스 + 확인 · 취소. 확인 = 고른 테마로 랜덤 켜기, 취소 = 랜덤 끄기 (사용자 결정, 2026-12-11)
import { el } from '../lib/dom.js';

// 설명(desc)은 기본 테마에만 — 나머지는 이름만 (사용자 결정, 2026-12-10)
const SKINS = [
  { id: 'default', name: '기본 테마', desc: '배경 사진 · 라이트/다크 모드' },
  { id: 'guestbook', name: '영지방명록' },
  { id: 'kurzan', name: '쿠르잔' },
  { id: 'requiem', name: '레퀴엠' },
  { id: 'kadan', name: '카단&카멘' },
  { id: 'belionar', name: '벨리오나르' },
  { id: 'kadarum', name: '카다룸' },
  { id: 'rimlake', name: '림레이크' },
];

export function setupSkinPicker() {
  const btn = document.getElementById('skin-open');
  const pop = document.getElementById('skin-pop');
  const list = document.getElementById('skin-list');
  if (!btn || !pop || !list) return;
  let timer = null;
  const randomBtn = document.getElementById('skin-random');
  const okBtn = document.getElementById('skin-random-ok');
  const cancelBtn = document.getElementById('skin-random-cancel');
  let picking = null; // 랜덤 테마를 고르는 중이면 체크한 테마 id 묶음 (Set)

  /** 랜덤 버튼 · 확인 · 취소 모양 */
  const syncRandom = () => {
    const on = window.loaTheme.random().on;
    randomBtn.setAttribute('aria-pressed', String(on));
    randomBtn.title = on ? '랜덤 테마 켜짐 — 새 탭마다 고른 테마 중 하나' : '새 탭마다 테마를 랜덤으로';
    randomBtn.setAttribute('aria-expanded', String(Boolean(picking)));
    pop.classList.toggle('picking', Boolean(picking));
    okBtn.hidden = !picking;
    cancelBtn.hidden = !picking;
    okBtn.disabled = !picking || picking.size === 0; // 하나도 고르지 않으면 확인 불가
  };

  /** 고르는 중: 테마를 눌러도 바뀌지 않고 체크만 */
  const drawPicking = () => {
    list.replaceChildren(...SKINS.map((s) => {
      const box = el('input', { class: 'skin-random-check', type: 'checkbox', 'aria-label': `${s.name} 랜덤에 넣기` });
      box.checked = picking.has(s.id);
      box.addEventListener('change', () => {
        if (box.checked) picking.add(s.id); else picking.delete(s.id);
        syncRandom();
      });
      return el('li', {},
        el('label', { class: 'skin-item picking', 'data-skin': s.id },
          el('span', { class: `skin-thumb skin-thumb-${s.id}`, 'aria-hidden': 'true' }, el('i')),
          el('span', { class: 'skin-text' },
            el('span', { class: 'skin-name' }, s.name),
            s.desc && el('span', { class: 'skin-desc' }, s.id === 'default' ? '라이트 · 다크는 반반' : s.desc)),
          box));
    }));
  };

  const startPicking = () => {
    picking = new Set(window.loaTheme.random().picks); // 처음엔 비어 있고, 그 뒤엔 지난번에 고른 테마
    drawPicking();
    syncRandom();
    list.querySelector('input')?.focus();
  };
  const stopPicking = () => {
    if (!picking) return;
    picking = null;
    draw();
    syncRandom();
  };

  randomBtn.addEventListener('click', () => (picking ? stopPicking() : startPicking()));
  okBtn.addEventListener('click', () => {
    if (!picking?.size) return;
    window.loaTheme.setRandom({ on: true, picks: [...picking] });
    stopPicking();
    randomBtn.focus();
  });
  cancelBtn.addEventListener('click', () => {
    const { picks } = window.loaTheme.random();
    window.loaTheme.setRandom({ on: false, picks }); // 끄기 — 고른 목록은 다음을 위해 남겨 둔다
    stopPicking();
    randomBtn.focus();
  });

  const draw = () => {
    if (picking) { drawPicking(); return; }
    const now = window.loaTheme.skin();
    list.replaceChildren(...SKINS.map((s) => el('li', {},
      el('button', {
        class: 'skin-item', type: 'button', 'data-skin': s.id,
        'aria-pressed': String(s.id === now),
        onclick: () => choose(s.id),
      },
      el('span', { class: `skin-thumb skin-thumb-${s.id}`, 'aria-hidden': 'true' }, el('i')),
      el('span', { class: 'skin-text' },
        el('span', { class: 'skin-name' }, s.name),
        s.desc && el('span', { class: 'skin-desc' }, s.desc)), // 설명은 기본 테마만 (사용자 결정, 2026-12-10)
      el('span', { class: 'skin-check', 'aria-hidden': 'true' }, s.id === now ? '✓' : '')))));
  };

  const open = (byKeyboard) => {
    picking = null;
    draw();
    syncRandom();
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    if (byKeyboard) list.querySelector('[aria-pressed="true"]')?.focus();
  };
  const close = () => {
    if (pop.hidden) return;
    picking = null; // 확인하지 않고 닫으면 고르던 것은 버린다
    pop.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };

  // 바꾸는 동안만 카드 · 글자 색이 부드럽게 바뀌게 (모드 전환 버튼과 같은 방식, 움직임 줄이기면 CSS가 끈다)
  const choose = (id) => {
    if (id !== window.loaTheme.skin()) {
      document.documentElement.classList.add('theme-switching');
      clearTimeout(timer);
      timer = setTimeout(() => document.documentElement.classList.remove('theme-switching'), 600);
      window.loaTheme.setSkin(id);
    }
    close();
    btn.focus();
  };

  syncRandom();
  btn.addEventListener('click', (e) => (pop.hidden ? open(e.detail === 0) : close()));
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !e.target.closest('.skin-wrap')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      e.stopPropagation();
      if (picking) { stopPicking(); randomBtn.focus(); return; } // Esc는 고르기부터 접는다
      close();
      btn.focus();
    }
  }, true);
}
