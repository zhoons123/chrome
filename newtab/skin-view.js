// 테마 고르기 (prd.md F14): 오른쪽 아래 설정과 모드 전환 사이의 버튼 → 위로 뜨는 작은 창에서 테마를 고른다
// 테마 값 자체는 theme-init.js(window.loaTheme)가 localStorage에 두고 첫 화면 전에 적용한다 (깜빡임 방지)
import { el } from '../lib/dom.js';

const SKINS = [
  { id: 'default', name: '기본 테마', desc: '배경 사진 · 라이트/다크 모드' },
  { id: 'guestbook', name: '영지방명록', desc: '나무 액자와 양피지' },
  { id: 'kurzan', name: '쿠르잔', desc: '붉은 수정 산 · 용암빛' },
  { id: 'requiem', name: '레퀴엠', desc: '에메랄드빛 고목과 별빛' },
  { id: 'kadan', name: '카단&카멘', desc: '번개 치는 폐허와 어둠의 눈' },
  { id: 'belionar', name: '벨리오나르', desc: '설산 아래 무지개 도시' },
  { id: 'kadarum', name: '카다룸', desc: '푸른 바다 위 빛의 성채' },
  { id: 'rimlake', name: '림레이크', desc: '무지개 호수와 꽃 언덕' },
];

export function setupSkinPicker() {
  const btn = document.getElementById('skin-open');
  const pop = document.getElementById('skin-pop');
  const list = document.getElementById('skin-list');
  if (!btn || !pop || !list) return;
  let timer = null;

  const draw = () => {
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
        el('span', { class: 'skin-desc' }, s.desc)),
      el('span', { class: 'skin-check', 'aria-hidden': 'true' }, s.id === now ? '✓' : '')))));
  };

  const open = (byKeyboard) => {
    draw();
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    if (byKeyboard) list.querySelector('[aria-pressed="true"]')?.focus();
  };
  const close = () => {
    if (pop.hidden) return;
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

  btn.addEventListener('click', (e) => (pop.hidden ? open(e.detail === 0) : close()));
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !e.target.closest('.skin-wrap')) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      e.stopPropagation();
      close();
      btn.focus();
    }
  }, true);
}
