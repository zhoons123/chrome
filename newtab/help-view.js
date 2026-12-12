// 처음 설치 안내 · 단축키 도움말 (prd.md F18, 사용자 결정 2026-12-11)
// 숨은 조작(마우스를 움직이면 나타남 · Shift + 휠 · 끌어서 끄기 · 압핀)이 많아서,
// 처음 쓰는 사람(심사위원 포함)이 놓치지 않게 처음 한 번 안내하고, 언제든 ? 로 단축키를 다시 본다.
import { el, svgEl } from '../lib/dom.js';
import { startTour, endTour, playStep } from './tour.js';
import { KEYS, getValue, setValue } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);

/** 마우스 왼쪽 버튼으로 끌기 — 글자 대신 그림 키 */
const MOUSE_DRAG = { icon: 'mouse-left', label: '마우스 왼쪽 버튼으로 끌기' };

/**
 * 단축키 묶음 — [키 목록, 설명]. 키 하나는 문자열(또는 그림 키), '+'로 잇는 조합은 배열.
 * 한 줄에 3묶음씩 놓이므로 줄 수가 비슷한 묶음끼리 같은 줄에 둔다 (윗줄 = 긴 것, 아랫줄 = 짧은 것).
 */
const SHORTCUTS = [
  ['홈화면', [
    [['마우스 이동'], '검색창 · 위젯 버튼 · 고정한 카드가 나타나요'],
    [[['Shift', '휠 ↓']], '즐겨찾기 • 북마크 열기'],
    [[['Shift', '휠 ↑']], '즐겨찾기 • 북마크 닫기'],
    [['Esc'], '열린 패널 · 작은 창 닫기'],
    [['?'], '이 도움말 열기'],
  ]],
  ['즐겨찾기 • 북마크', [
    [[MOUSE_DRAG], '끌어서 둘러보기'],
    [[['Ctrl', '휠']], '확대 · 축소'],
    [['Enter'], '카드 검색창'],
    [['가운데 클릭'], '새 탭에서 열기'],
  ]],
  ['상세 창 · 그래프', [
    [['Esc'], '닫기 (바깥 클릭 · × 도 같음)'],
    [['←', '→'], '거래소 그래프 날짜 옮기기'],
    [['Home', 'End'], '거래소 그래프 처음 · 마지막 날'],
  ]],
  ['위젯 카드 (패널 · 메모 · 날씨)', [
    [[MOUSE_DRAG], '제목 줄 · 테두리를 잡고 옮기기'],
    [['압핀'], '현재 자리 기억 — 새 탭에서도 그 자리'],
  ]],
  ['메모', [
    [['Enter'], '제목에서 내용으로'],
    [['모서리 드래그'], '크기 바꾸기 (네 모서리)'],
  ]],
  ['스티커 (선택한 스티커)', [
    [['[', ']'], '기울이기 (5°)'],
    [['Delete'], '지우기'],
  ]],
];

/** 처음 설치 안내 9장 (문구는 사용자가 정함, 2026-12-12 — 이어지는 시연은 한 장으로 합침)
 *  1장은 가운데 카드, 2장부터는 화면 아래 대화창 — 그동안 위의 진짜 화면에서 play 이름의 시연을 한다 (newtab/tour.js) */
const STEPS = [
  { img: '../icons/icon128.png', title: 'ARKive에 오신 것을 환영합니다.', text: '로스트아크 모험가를 위한 맞춤형 새 탭 환경을 제공합니다.' },
  { play: 'search', title: '마우스를 움직여 ARKive를 시작하세요.', text: '마우스를 움직이면 위젯버튼과 검색창이 나타납니다.' },
  { play: 'widgets', title: '다양한 정보를 위젯으로 확인하세요.', text: '원정대 숙제 · 오늘의 일정 · 거래소 · 경매장 · 밸패 정보 등 다양한 정보를 위젯으로 제공합니다.' },
  { play: 'arrange', title: '위젯을 원하는 대로 배치하세요.', text: '위젯을 드래그하여 옮기고 고정 버튼을 눌러 위치를 저장할 수 있습니다.\n화면 아래 X버튼에 놓거나 위젯버튼을 클릭 또는 모두 닫기 버튼을 클릭하면 닫힙니다.' },
  { play: 'decorate', title: '메모와 스티커로 나만의 새 탭을 꾸며 보세요.', text: '필요한 내용을 메모로 기록하고, 스티커를 화면이나 메모 안에 자유롭게 붙일 수 있습니다.' },
  { play: 'theme', title: '취향에 맞는 테마를 선택하세요.', text: '다양한 배경 테마로 나만의 새 탭을 꾸밀 수 있습니다.' },
  { play: 'bookmarks', title: '자주 사용하는 사이트를 빠르게 이용하세요.', text: 'Shift + 휠 ↓ 시 즐겨찾기와 북마크가 켜집니다.\nShift + 휠 ↑ 시 즐겨찾기와 북마크가 꺼집니다.' },
  { play: 'start', title: '체험 후 결정할 수 있습니다.', text: '초기에는 샘플 데이터로 기능을 체험해볼 수 있습니다.\n설정에서 API 키와 대표 캐릭터를 입력하면 내 원정대 정보로 바뀝니다.' },
  { play: 'help', title: '필요할 때 언제든 사용법을 확인하세요.', text: '오른쪽 아래 도움말(?) 버튼을 클릭하거나 키보드의 ? 키를 누르면 단축키와 사용법을 확인할 수 있습니다.' },
];

const TYPE_MS = 28; // 대화창 글자가 한 글자씩 나오는 빠르기
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let step = 0;
let ctx = { openOptions: () => {} };

export async function setupHelp({ openOptions } = {}) {
  ctx = { openOptions: openOptions || ctx.openOptions };
  drawShortcuts();
  $('help-open').addEventListener('click', openHelp);
  $('help-close').addEventListener('click', () => $('help-dialog').close());
  $('help-onboarding').addEventListener('click', () => { $('help-dialog').close(); openOnboarding(); });
  setupOnboarding();
  closeOnBackdrop($('help-dialog'));
  document.addEventListener('keydown', onKey);
  // 처음 한 번만 — 저장 실패(예: 시험 화면)는 안내를 띄우지 않는 쪽으로
  const seen = await getValue(KEYS.ONBOARDED, false).catch(() => true);
  if (!seen) openOnboarding();
}

/** ? 키 = 도움말 (글자를 쓰는 칸 · 다른 창이 열려 있을 때는 그대로) */
function onKey(e) {
  if (e.key !== '?' || e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target;
  if (t.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  openHelp();
}

function openHelp() {
  const d = $('help-dialog');
  if (d.open) return;
  d.showModal();
  $('help-close').focus({ preventScroll: true });
}

/** 바깥(어두운 배경)을 누르면 닫기 — 안쪽 상자가 꽉 차 있어서 target이 dialog면 바깥 */
function closeOnBackdrop(d) {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  // 뒤 패널의 Esc 처리(panels.js)로 넘기지 않는다
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
}

/** 왼쪽 버튼을 칠한 마우스 그림 (색은 글자색 · 강조색을 따라감) */
const mouseIcon = () => svgEl('svg', { viewBox: '0 0 20 28', 'aria-hidden': 'true' },
  svgEl('path', { class: 'hp-mouse-left', d: 'M9.2 2.1 C5 2.4 2 5.4 2 9.6 V11.6 H9.2 Z' }),
  svgEl('path', { class: 'hp-mouse-line', d: 'M10 2 C14.4 2 18 5.4 18 9.8 V18 C18 22.6 14.6 26 10 26 C5.4 26 2 22.6 2 18 V9.8 C2 5.4 5.6 2 10 2 Z M2 11.6 H18 M10 2 V11.6' }));

/** 키 하나 → <kbd>(그림 키는 그림만), 조합(배열) → kbd + kbd */
const keyCap = (k) => (Array.isArray(k)
  ? el('span', { class: 'hp-combo' }, k.flatMap((x, i) => (i ? [el('span', { class: 'hp-plus', 'aria-hidden': 'true' }, '+'), el('kbd', {}, x)] : [el('kbd', {}, x)])))
  : k.icon
    ? el('span', { class: 'hp-mouse', role: 'img', 'aria-label': k.label, title: k.label }, mouseIcon())
    : el('kbd', {}, k));

function drawShortcuts() {
  $('help-list').replaceChildren(...SHORTCUTS.map(([group, rows]) => el('section', { class: 'hp-group' },
    el('h3', { class: 'hp-group-title' }, group),
    el('dl', { class: 'hp-rows' }, rows.map(([keys, what]) => el('div', { class: 'hp-row' },
      el('dt', { class: 'hp-keys' }, keys.map(keyCap)),
      el('dd', {}, what)))))));
}

/* ───────── 처음 설치 안내 ───────── */

function setupOnboarding() {
  const d = $('onboarding');
  $('ob-dots').replaceChildren(...STEPS.map((_, i) => el('button', {
    class: 'ob-dot', type: 'button', 'aria-label': `${i + 1}번째 안내`, onclick: () => go(i),
  })));
  $('ob-prev').addEventListener('click', () => go(step - 1));
  $('ob-next').addEventListener('click', () => (step < STEPS.length - 1 ? go(step + 1) : d.close()));
  $('ob-skip').addEventListener('click', () => d.close());
  $('ob-settings').addEventListener('click', () => { d.close(); ctx.openOptions(); });
  $('ob-close').addEventListener('click', () => d.close());
  // 어떻게 닫든(끝 · 건너뛰기 · × · Esc · 바깥) 본 것으로 기록 — 다시 띄우지 않는다
  d.addEventListener('close', () => {
    stopTyping();
    endTour();
    document.removeEventListener('keydown', onTourKey, true);
    setValue(KEYS.ONBOARDED, true).catch(() => {});
  });
}

/** 안내가 열려 있는 동안의 키 — 모달이 아니라서 문서에서 먼저 받는다 (뒤 패널 · 즐겨찾기 화면으로 넘기지 않음) */
function onTourKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); $('onboarding').close(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); advance(); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); go(step - 1); }
}

function openOnboarding() {
  const d = $('onboarding');
  if (d.open) return;
  step = -1;
  // 바깥(뒤 화면) 클릭: 1장은 닫기, 2장부터는 다음 (게임 대화창처럼)
  startTour({ onOutside: () => (step === 0 ? d.close() : advance()) });
  go(0);
  d.show();
  document.addEventListener('keydown', onTourKey, true);
  $('ob-next').focus({ preventScroll: true });
}

function go(i) {
  const next = Math.max(0, Math.min(STEPS.length - 1, i));
  const dir = next >= step ? 'fwd' : 'back';
  step = next;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  stopTyping();
  // 2장부터는 액자가 화면 아래(6시 방향)로 내려가 대화창이 된다 — 위치 · 너비는 CSS transition
  $('onboarding').classList.toggle('talk', step > 0);
  $('ob-stage').replaceChildren(step === 0 ? introCard(s, dir) : talkCard(s, dir, last));
  $('ob-dots').querySelectorAll('.ob-dot').forEach((dot, n) => dot.setAttribute('aria-current', String(n === step)));
  $('ob-count').textContent = `${step + 1} / ${STEPS.length}`;
  $('ob-prev').hidden = step === 0;
  $('ob-skip').hidden = last;
  $('ob-settings').hidden = !last;
  $('ob-next').textContent = last ? '시작하기' : '다음';
  playStep(s.play || null);
}

/** 1장 — 가운데 카드: 아이콘 · 제목 · 설명 (세 간격이 같게) */
function introCard(s, dir) {
  return el('div', { class: `ob-slide ${dir}` },
    el('span', { class: 'ob-icon ob-logo', 'aria-hidden': 'true' }, el('img', { src: s.img, alt: '' })),
    el('div', { class: 'ob-main' },
      el('h2', { class: 'ob-title', id: 'ob-title' }, s.title),
      el('div', { class: 'ob-body' }, el('p', { class: 'ob-text' }, s.text))));
}

/** 2장부터 — 대화창: 제목 + 한 글자씩 나오는 설명 + ▼ */
function talkCard(s, dir, last) {
  const typed = el('span', { class: 'ob-typed', 'aria-hidden': 'true' });
  const card = el('div', { class: `ob-talk ${dir}`, onclick: advance },
    el('h2', { class: 'ob-title', id: 'ob-title' }, s.title),
    // 읽기 프로그램에는 처음부터 문장 전체를, 화면에는 한 글자씩
    el('p', { class: 'ob-say' }, el('span', { class: 'visually-hidden' }, s.text), typed),
    last ? null : el('span', { class: 'ob-more', 'aria-hidden': 'true' }, '▼'));
  startTyping(typed, s.text, card);
  return card;
}

let typing = null; // { timer, finish }

function startTyping(node, text, card) {
  const finish = () => { stopTyping(); node.textContent = text; card.classList.add('done'); };
  if (reducedMotion()) { finish(); return; }
  let n = 0;
  const timer = setInterval(() => {
    n += 1;
    node.textContent = text.slice(0, n);
    if (n >= text.length) finish();
  }, TYPE_MS);
  typing = { timer, finish };
}

function stopTyping() {
  if (typing) clearInterval(typing.timer);
  typing = null;
}

/** 대화창을 누르거나 → — 글자가 나오는 중이면 끝까지 보여 주고, 다 나왔으면 다음 장 (게임 대화창처럼) */
function advance() {
  if (typing) { typing.finish(); return; }
  if (step < STEPS.length - 1) go(step + 1);
}
