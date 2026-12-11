// 처음 설치 안내 · 단축키 도움말 (prd.md F18, 사용자 결정 2026-12-11)
// 숨은 조작(마우스를 움직이면 나타남 · Shift + 휠 · 끌어서 끄기 · 압핀)이 많아서,
// 처음 쓰는 사람(심사위원 포함)이 놓치지 않게 처음 한 번 안내하고, 언제든 ? 로 단축키를 다시 본다.
import { el } from '../lib/dom.js';
import { KEYS, getValue, setValue } from '../lib/storage.js';

const $ = (id) => document.getElementById(id);

/** 단축키 묶음 — [키 목록, 설명]. 키 하나는 문자열, '+'로 잇는 조합은 배열 */
const SHORTCUTS = [
  ['새 탭', [
    [['마우스 이동'], '검색창 · 위젯 버튼 · 고정한 카드가 나타나요'],
    [[['Shift', '휠 ↓']], '즐겨찾기 • 북마크 열기'],
    [[['Shift', '휠 ↑']], '즐겨찾기 • 북마크 닫기'],
    [['Esc'], '열린 패널 · 작은 창 닫기'],
    [['?'], '이 도움말 열기'],
  ]],
  ['검색창', [
    [['↑', '↓'], '추천 검색어 고르기'],
    [['Enter'], '검색'],
    [['Esc'], '추천 목록 닫기'],
  ]],
  ['위젯 카드 (패널 · 메모 · 날씨)', [
    [['끌기'], '제목 줄 · 테두리를 잡고 옮기기'],
    [['압핀'], '지금 자리에 고정 — 새 탭에서도 그 자리'],
    [['6시 X'], '끄는 동안 아래 가운데 X에 놓으면 닫기'],
  ]],
  ['즐겨찾기 • 북마크', [
    [['끌기', '휠'], '둘러보기'],
    [[['Ctrl', '휠']], '앞뒤로 다가가기'],
    [['←', '→', '↑', '↓'], '돌리기'],
    [['Home'], '처음 방향'],
    [['글자'], '카드 찾기 — Enter로 열기'],
    [['가운데 클릭'], '새 탭에서 열기'],
  ]],
  ['메모', [
    [['Enter'], '제목에서 내용으로'],
    [['모서리 끌기'], '크기 바꾸기 (네 모서리)'],
  ]],
  ['스티커 (고른 스티커)', [
    [['←', '→', '↑', '↓'], '옮기기 (Shift = 4배)'],
    [['+', '−'], '크기'],
    [['[', ']'], '기울이기 (5°)'],
    [['Delete'], '지우기'],
    [[['Shift', '모서리 바깥 끌기']], '15°씩 기울이기'],
  ]],
  ['상세 창 · 그래프', [
    [['Esc'], '닫기 (바깥 클릭 · × 도 같음)'],
    [['←', '→'], '거래소 그래프 날짜 옮기기'],
    [['Home', 'End'], '거래소 그래프 처음 · 마지막 날'],
  ]],
];

/** 처음 설치 안내 4장 — icon은 화면에 있는 버튼의 그림을 그대로 빌려 쓴다(같은 그림이라 찾기 쉬움) */
const STEPS = [
  { img: '../icons/icon128.png', title: 'ARKive에 오신 것을 환영합니다.',
    text: ['로스트아크 모험가를 위한 맞춤형 새 탭 환경을 제공합니다.', '초기 화면에는 배경만 표시됩니다.', '마우스를 움직여 검색 기능과 다양한 위젯을 이용해 보세요.'] },
  { icon: '.quick-btn[data-panel="panel-roster"] svg', badge: '위젯', title: '숙제 · 일정 · 시세를 한 화면에',
    text: ['원정대 숙제 · 오늘의 일정 · 거래소 시세 · 경매장 검색 · 이번 주 밸패 버튼을 누르면 패널이 열려요.', '제목 줄을 끌어 옮기고, 압핀으로 그 자리에 고정해요. 끄는 동안 아래 가운데 X에 놓으면 닫혀요.'] },
  { icon: '#sticker-open svg', badge: '꾸미기', title: '숨은 기능도 있어요',
    text: ['Shift + 휠을 아래로 내리면 즐겨찾기 • 북마크가 펼쳐져요.', '메모 · 스티커 · 테마로 새 탭을 꾸며 보세요. 스티커는 메모 안에도 붙일 수 있어요.'] },
  { icon: '#open-options svg', badge: '시작하기', title: 'API 키를 넣으면 내 원정대로',
    text: ['지금은 API 키가 없으면 체험 모드(샘플 데이터)로 보여요.', '설정에서 로스트아크 API 키와 대표 캐릭터를 넣으면 내 원정대 숙제와 일정 알림이 켜져요.', '단축키는 오른쪽 아래 도움말(?) 버튼이나 ? 키로 언제든 볼 수 있어요.'] },
];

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
  closeOnBackdrop($('onboarding'));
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

/** 키 하나 → <kbd>, 조합(배열) → kbd + kbd */
const keyCap = (k) => (Array.isArray(k)
  ? el('span', { class: 'hp-combo' }, k.flatMap((x, i) => (i ? [el('span', { class: 'hp-plus', 'aria-hidden': 'true' }, '+'), el('kbd', {}, x)] : [el('kbd', {}, x)])))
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
  d.addEventListener('close', () => { setValue(KEYS.ONBOARDED, true).catch(() => {}); });
  d.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(step + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(step - 1); }
  });
}

function openOnboarding() {
  const d = $('onboarding');
  if (d.open) return;
  step = -1;
  go(0);
  d.showModal();
  $('ob-next').focus({ preventScroll: true });
}

function go(i) {
  const next = Math.max(0, Math.min(STEPS.length - 1, i));
  const dir = next >= step ? 'fwd' : 'back';
  step = next;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const card = el('div', { class: `ob-slide ${dir}` },
    el('span', { class: `ob-icon${s.img ? ' ob-logo' : ''}`, 'aria-hidden': 'true' }, s.img ? el('img', { src: s.img, alt: '' }) : iconOf(s.icon)),
    s.badge ? el('span', { class: 'ob-badge' }, s.badge) : null, // 첫 장은 이름표 없이 아이콘만
    // 제목과 설명은 아이콘 밑 남는 높이에 같은 간격으로 (아이콘↔제목 = 제목↔설명 = 설명↔아래 줄)
    el('div', { class: 'ob-main' },
      el('h2', { class: 'ob-title', id: 'ob-title' }, s.title),
      el('div', { class: 'ob-body' }, ...s.text.map((t) => el('p', { class: 'ob-text' }, t)))));
  $('ob-stage').replaceChildren(card);
  $('ob-dots').querySelectorAll('.ob-dot').forEach((dot, n) => dot.setAttribute('aria-current', String(n === step)));
  $('ob-count').textContent = `${step + 1} / ${STEPS.length}`;
  $('ob-prev').hidden = step === 0;
  $('ob-skip').hidden = last;
  $('ob-settings').hidden = !last;
  $('ob-next').textContent = last ? '시작하기' : '다음';
}

/** 화면 버튼의 그림을 복사 — 없으면 빈 자리 */
function iconOf(selector) {
  const src = document.querySelector(selector);
  if (!src) return null;
  const copy = src.cloneNode(true);
  copy.removeAttribute('id');
  return copy;
}
