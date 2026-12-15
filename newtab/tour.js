// 처음 설치 안내의 "실제 화면 시연" (prd.md F18, 사용자 결정 2026-12-12)
// 2장부터 화면 아래 안내 카드가 뜨는 동안, 그 위의 진짜 새 탭 화면에서 설명하는 버튼만 테두리로 밝히고(스포트라이트)
// 나머지는 어둡게 한 뒤, 가짜 커서가 와서 누르는 모습을 보여 준다 — 글을 읽지 않아도 알 수 있게.
// 시연 중 바꾼 것은 저장하지 않는다: 압핀 · 테마는 모양만 바꾸고, 메모 · 스티커는 가짜 카드, 연 패널 · 창은 끝나면 닫는다.
// 시연하는 동안만 기본 테마 · 라이트 모드 · 맑은 낮 배경으로 보이고, 안내를 닫으면 원래대로 (사용자 결정, 2026-12-12).
import { el, svgEl } from '../lib/dom.js';
import { openGallery, closeGallery } from './gallery.js';
import { revealShortcuts } from './shortcuts-view.js';
import { previewWidgetEdit } from './launcher-view.js';

const $ = (id) => document.getElementById(id);
const q = (sel, root = document) => root.querySelector(sel);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

class Cancelled extends Error {}

let layer = null;       // { block, spot, cursor, ripple, keys }
let run = 0;            // 장이 바뀔 때마다 늘려 이전 시연을 멈춘다
let saved = null;       // 시연 전 <html> 테마 값
let undo = [];          // 이 장에서 바꾼 것을 되돌리는 함수들
let spotTarget = null;  // 스포트라이트가 따라가는 요소(또는 요소 목록)
let raf = 0;

/* ───────── 시작 · 끝 ───────── */

/** 안내를 열 때 — 화면을 기본 테마 · 라이트 · 맑은 낮으로 (저장하지 않음) */
export function startTour({ onOutside } = {}) {
  if (layer) return;
  const root = document.documentElement;
  saved = { skin: root.dataset.skin, theme: root.dataset.theme, tone: root.dataset.lightTone };
  root.dataset.skin = 'default';
  root.dataset.theme = 'light';
  root.dataset.lightTone = 'light';
  root.classList.add('tour');
  layer = {
    block: el('div', { class: 'tour-block dim', 'aria-hidden': 'true' }),
    // 어둡게 하는 막에 설명하는 요소마다 구멍(SVG 마스크) — 버튼과 패널처럼 떨어진 두 곳도 따로 밝힌다
    dim: svgEl('svg', { class: 'tour-dim', 'aria-hidden': 'true' },
      svgEl('defs', {}, svgEl('mask', { id: 'tour-mask' }, svgEl('rect', { width: '100%', height: '100%', fill: '#fff' }))),
      svgEl('rect', { width: '100%', height: '100%', mask: 'url(#tour-mask)', class: 'tour-dim-fill' })),
    rings: el('div', { class: 'tour-rings', 'aria-hidden': 'true' }),
    ripple: el('span', { class: 'tour-ripple', 'aria-hidden': 'true' }),
    keys: el('div', { class: 'tour-keys', 'aria-hidden': 'true' }),
    cursor: el('span', { class: 'tour-cursor', 'aria-hidden': 'true' },
      svgEl('svg', { viewBox: '0 0 14 20', width: 22, height: 31 },
        svgEl('path', { d: 'M1 1 L1 15 L4.8 11.4 L7.6 18 L10.2 16.9 L7.5 10.4 L12.6 10.4 Z' }))),
  };
  // 시연 중에는 뒤 화면을 누를 수 없다 — 누르면 안내 카드가 정한 대로(1장만 닫기), 뒤 패널의 "바깥 클릭"으로 넘기지 않음
  const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
  layer.block.addEventListener('pointerdown', stop, true);
  layer.block.addEventListener('click', (e) => { stop(e); onOutside?.(); });
  document.body.append(layer.block, layer.dim, layer.rings, layer.ripple, layer.keys, layer.cursor);
  const tick = () => { placeSpot(); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
}

/** 안내를 닫을 때 — 시연을 멈추고 화면을 원래대로 */
export function endTour() {
  if (!layer) return;
  run += 1;
  cleanup();
  cancelAnimationFrame(raf);
  Object.values(layer).forEach((n) => n.remove());
  layer = null;
  const root = document.documentElement;
  root.classList.remove('tour');
  for (const [key, value] of Object.entries({ skin: saved.skin, theme: saved.theme, lightTone: saved.tone })) {
    if (value === undefined) delete root.dataset[key]; else root.dataset[key] = value;
  }
}

/** 장 바꾸기 — 0 = 가운데 환영 카드(뒤 화면은 흐리게), 그 뒤는 장마다 시연 */
export function playStep(name) {
  if (!layer) return;
  run += 1;
  const token = run;
  cleanup();
  layer.block.classList.toggle('dim', !name);
  spot(null);
  hideCursor();
  const play = PLAYS[name];
  if (!play) return;
  const ctx = makeCtx(token);
  play(ctx).catch((e) => { if (!(e instanceof Cancelled)) console.warn('안내 시연', e); });
}

function cleanup() {
  const list = undo.reverse();
  undo = [];
  for (const fn of list) { try { fn(); } catch { /* 이미 사라진 요소 */ } }
  layer?.keys.replaceChildren();
  layer?.keys.classList.remove('show');
}

/* ───────── 스포트라이트 · 커서 ───────── */

function spot(target) {
  spotTarget = target;
  layer.dim.classList.toggle('on', Boolean(target));
  layer.rings.classList.toggle('on', Boolean(target));
}

/** 따라가는 요소마다 구멍 · 테두리를 맞춘다 — 끌려가는 패널도 따라가게 매 프레임 */
function placeSpot() {
  if (!spotTarget) return;
  const pad = 8;
  const rects = (Array.isArray(spotTarget) ? spotTarget : [spotTarget])
    .filter((n) => n?.isConnected)
    .map((n) => n.getBoundingClientRect())
    .filter((r) => r.width || r.height);
  const mask = layer.dim.querySelector('mask');
  const holes = [...mask.querySelectorAll('rect.hole')];
  const rings = [...layer.rings.children];
  rects.forEach((r, i) => {
    const box = { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
    const hole = holes[i] || mask.appendChild(svgEl('rect', { class: 'hole', rx: 14, fill: '#000' }));
    hole.setAttribute('x', box.x); hole.setAttribute('y', box.y);
    hole.setAttribute('width', box.w); hole.setAttribute('height', box.h);
    const ring = rings[i] || layer.rings.appendChild(el('span', { class: 'tour-ring' }));
    Object.assign(ring.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  });
  holes.slice(rects.length).forEach((n) => n.remove());
  rings.slice(rects.length).forEach((n) => n.remove());
}

const center = (node) => {
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

let cursorAt = null;

function hideCursor() {
  layer.cursor.classList.remove('show');
  cursorAt = null;
}

function makeCtx(token) {
  const alive = () => { if (token !== run || !layer) throw new Cancelled(); };
  const wait = (ms) => new Promise((res, rej) => setTimeout(() => (token === run && layer ? res() : rej(new Cancelled())), reduced() ? Math.min(ms, 60) : ms));

  /** 커서를 (x, y)로 — 처음이면 안내 카드 위 가운데에서 나타난다 */
  async function move(x, y, ms = 700) {
    alive();
    const c = layer.cursor;
    if (!cursorAt) {
      cursorAt = { x: innerWidth / 2, y: innerHeight - 260 };
      c.style.translate = `${cursorAt.x}px ${cursorAt.y}px`;
      c.classList.add('show');
    }
    const from = `${cursorAt.x}px ${cursorAt.y}px`;
    const to = `${x}px ${y}px`;
    cursorAt = { x, y };
    c.style.translate = to;
    if (!reduced()) await c.animate([{ translate: from }, { translate: to }], { duration: ms, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' }).finished.catch(() => {});
    alive();
  }
  const moveTo = (node, ms) => { const p = center(node); return move(p.x, p.y, ms); };

  /** 누르는 모양(물결) — real이면 그 요소를 진짜로 누른다 */
  async function press(node, { real = false } = {}) {
    alive();
    const p = cursorAt || center(node);
    const r = layer.ripple;
    r.style.translate = `${p.x}px ${p.y}px`;
    r.classList.remove('go');
    void r.offsetWidth; // 효과를 처음부터 다시
    r.classList.add('go');
    layer.cursor.classList.add('down');
    await wait(140);
    layer.cursor.classList.remove('down');
    alive();
    if (real) node.click();
  }

  /** 키 모양 안내 (예: Shift + 휠 ↓) */
  function keys(list, near) {
    const box = layer.keys;
    box.replaceChildren(...list.flatMap((k, i) => (i ? [el('span', { class: 'tour-plus' }, '+'), el('kbd', {}, k)] : [el('kbd', {}, k)])));
    const p = near ? center(near) : { x: innerWidth / 2, y: innerHeight / 2 };
    box.style.translate = `${p.x}px ${p.y}px`;
    box.classList.add('show');
  }

  /** 움직임 — 끝난 뒤 장이 바뀌었으면 멈춘다 (닫힌 뒤 늦게 패널을 다시 여는 일이 없게) */
  const anim = async (node, frames, opts) => { alive(); await animate(node, frames, opts); alive(); };

  return { alive, wait, move, moveTo, press, keys, spot, anim };
}

/* ───────── 장마다 필요한 준비 ───────── */

/** 검색창 · 버튼이 아직 숨어 있으면 꺼낸다 (마우스를 움직인 것과 같게) */
function ensureRevealed() {
  const form = $('search');
  if (!form.classList.contains('show')) document.dispatchEvent(new MouseEvent('mousemove', { clientX: 0, clientY: 0 }));
  if (!form.classList.contains('show')) {
    for (let i = 1; i <= 3; i += 1) document.dispatchEvent(new MouseEvent('mousemove', { clientX: i * 30, clientY: i * 30 }));
  }
  if (!form.classList.contains('show')) { form.classList.add('show'); revealShortcuts(); }
  keepFocus(); // 검색창이 나타나며 입력칸으로 가져간 포커스를 안내 카드로
}

/** 패널 · 검색창이 가져간 포커스를 안내 카드의 "다음" 버튼으로 돌린다 (Enter가 검색되지 않게) */
function keepFocus() { $('ob-next')?.focus({ preventScroll: true }); }

const widgetBtn = (id) => q(`.quick-btn[data-panel="${id}"]`);

/** 패널 열기 — 시연이 연 것만 장이 바뀔 때 닫는다 */
function openPanel(id) {
  const panel = $(id);
  if (!panel.classList.contains('open')) {
    widgetBtn(id).click();
    keepFocus();
    undo.push(() => { if (panel.classList.contains('open')) widgetBtn(id).click(); });
  }
  return panel;
}

/** 요소의 인라인 스타일 · 속성을 잠깐 바꾸고, 장이 바뀌면 되돌린다 */
function tempAttr(node, name, value) {
  const had = node.hasAttribute(name);
  const old = node.getAttribute(name);
  node.setAttribute(name, value);
  undo.push(() => { if (had) node.setAttribute(name, old); else node.removeAttribute(name); });
}

/** WAAPI 움직임 — 장이 바뀌면 지운다 */
function animate(node, frames, opts) {
  const a = node.animate(frames, { fill: 'forwards', easing: 'cubic-bezier(0.45, 0, 0.2, 1)', ...opts, duration: reduced() ? 1 : opts.duration });
  undo.push(() => a.cancel());
  return a.finished.catch(() => {});
}

/** 가짜 요소 — 장이 바뀌면 지운다 */
function fake(node) {
  document.body.append(node);
  undo.push(() => node.remove());
  return node;
}

/** 가짜 메모 카드 (저장 안 함) — 글은 쓰는 쪽에서 body.value로 넣는다 */
function fakeMemo() {
  const body = el('textarea', { class: 'memo-body', readonly: true, tabindex: '-1' });
  const target = el('div', { class: 'memo-sticker-box' }); // 놓을 자리를 빛내는 칸 (진짜 메모와 같은 모양)
  const wrap = el('div', { class: 'memo-body-wrap' }, body, target);
  const card = fake(el('article', { class: 'panel widget memo open tour-memo', 'aria-hidden': 'true' },
    el('header', { class: 'widget-head' }, el('input', { class: 'memo-title', readonly: true, tabindex: '-1', value: '오늘 할 일' })),
    wrap,
    el('footer', { class: 'memo-foot' }, el('span', { class: 'memo-delete' }, '메모 삭제'))));
  card.inert = true;
  return { card, body, wrap, target };
}

/* ───────── 장마다 시연 ───────── */

const PLAYS = {
  /** 검색: 커서가 움직이면 검색창이 나타난다 — 이미 나타나 있으면 잠깐 숨겼다가 다시 */
  async search(c) {
    const form = $('search');
    const root = document.documentElement;
    const shown = form.classList.contains('show');
    if (shown) {
      form.classList.remove('show');
      ['quick', 'shortcuts'].forEach((id) => $(id).classList.remove('show'));
      undo.push(() => { form.classList.add('show'); ['quick', 'shortcuts'].forEach((id) => $(id).classList.add('show')); });
    }
    c.spot(form);
    await c.wait(500);
    const { x, y } = center(form);
    await c.move(x - 180, y + 60, 600);
    await c.move(x - 40, y - 30, 500);
    await c.move(x + 60, y + 20, 450);
    if (shown) {
      form.classList.add('show');
      ['quick', 'shortcuts'].forEach((id) => $(id).classList.add('show'));
    } else {
      ensureRevealed();
    }
    root.classList.remove('pre-reveal');
    await c.wait(600);
    await c.moveTo(q('#search-input') || form, 500);
  },

  /** 위젯 열기: 원정대 숙제 버튼 → 누르면 원정대 숙제 패널 */
  async widgets(c) {
    ensureRevealed();
    const btn = widgetBtn('panel-roster');
    c.spot(btn);
    await c.wait(400);
    await c.moveTo(btn, 800);
    await c.wait(250);
    await c.press(btn);
    const panel = openPanel('panel-roster');
    await c.wait(250);
    c.spot([btn, panel]);
  },

  /** 위젯 배치: 같은 패널을 끌어 옮기고 → 압핀으로 고정 → 닫는 방법 셋: 아래 X 버튼에 놓기 · 위젯 버튼 · 모두 닫기 (모양만 — 저장 안 함) */
  async arrange(c) {
    ensureRevealed();
    const panel = openPanel('panel-schedule');
    await c.wait(350);
    const head = q('.widget-head', panel);

    // ① 옮기기
    c.spot(head);
    let p = center(head);
    await c.move(p.x - 40, p.y, 800);
    await c.press(head);
    c.spot(panel);
    const dx = -Math.min(520, panel.getBoundingClientRect().left - 40);
    const dy = 140;
    await Promise.all([
      c.anim(panel, [{ translate: '0 0' }, { translate: `${dx}px ${dy}px` }], { duration: 1200 }),
      c.move(p.x - 40 + dx, p.y + dy, 1200),
    ]);
    await c.wait(350);

    // ② 압핀 고정
    const pinBtn = q('.pin-btn', panel);
    c.spot(pinBtn);
    await c.moveTo(pinBtn, 700);
    await c.wait(150);
    await c.press(pinBtn);
    const wasPinned = panel.classList.contains('pinned');
    tempAttr(pinBtn, 'aria-pressed', 'true');
    panel.classList.add('pinned');
    undo.push(() => panel.classList.toggle('pinned', wasPinned));
    await c.wait(450);
    c.spot(panel);
    await c.wait(450);

    // ③ 끌어서 닫기 — 진짜 X 버튼 자리(아래 가운데)는 안내 카드가 덮고 있어 안내 카드 바로 위에 같은 모양으로 띄운다
    const talk = $('onboarding').getBoundingClientRect();
    const zone = fake(el('div', { class: 'drop-zone tour-zone' },
      svgEl('svg', { viewBox: '0 0 24 24' }, svgEl('path', { d: 'M6 6l12 12M18 6L6 18' })),
      el('span', { class: 'drop-zone-label' }, '여기에 놓으면 끄기')));
    zone.style.bottom = `${innerHeight - talk.top + 30}px`;
    p = center(head);
    await c.move(p.x - 40, p.y, 700);
    await c.press(head);
    zone.classList.add('show');
    c.spot([panel, zone]);
    const z = center(zone);
    const pr = panel.getBoundingClientRect();
    const ex = dx + z.x - (pr.left + pr.width / 2);
    const ey = dy + z.y - (pr.top + 40);
    await Promise.all([
      c.anim(panel, [{ translate: `${dx}px ${dy}px` }, { translate: `${ex}px ${ey}px` }], { duration: 1100 }),
      c.move(z.x, z.y, 1100),
    ]);
    zone.classList.add('near');
    c.spot(zone);
    await c.anim(panel, [{ translate: `${ex}px ${ey}px`, scale: '1', rotate: '0deg', opacity: 1 },
      { translate: `${ex}px ${ey + 40}px`, scale: '0.1', rotate: '160deg', opacity: 0 }], { duration: 600 });
    widgetBtn('panel-schedule').click(); // 빨려 들어간 패널은 진짜로 닫는다 (위젯 버튼도 꺼진 모양)
    keepFocus();
    await c.wait(500);
    zone.classList.remove('show', 'near');

    // ④ 위젯 버튼으로 닫기 — 버튼을 눌러 다시 열고, 한 번 더 눌러 닫는다
    panel.getAnimations().forEach((a) => a.cancel()); // 빨려 들어간 모양을 풀어야 다시 보인다
    panel.classList.toggle('pinned', wasPinned);
    pinBtn.setAttribute('aria-pressed', String(wasPinned));
    const btn = widgetBtn('panel-schedule');
    c.spot(btn);
    await c.moveTo(btn, 800);
    await c.press(btn);
    openPanel('panel-schedule');
    c.spot([btn, panel]);
    await c.wait(1100);
    await c.press(btn);
    btn.click();
    keepFocus();
    c.spot(btn);
    await c.wait(900);

    // ⑤ 모두 닫기 — 패널 · 메모 · 날씨를 띄워 두고 한 번에. 진짜 버튼은 날씨 꺼짐 · 고정 닫힘을 저장하므로 누르지 않고 모양만
    openPanel('panel-schedule');
    const memo = fakeMemo();
    memo.body.value = '카오스 던전 2회\n가디언 토벌\n길드 출석 체크';
    const weather = $('weather');
    const closeAll = $('close-all');
    const weatherOn = !weather.classList.contains('off');
    c.spot([panel, memo.card, ...(weatherOn ? [weather] : []), closeAll]);
    await c.wait(700);
    await c.moveTo(closeAll, 1000);
    await c.wait(300);
    await c.press(closeAll);
    btn.click();
    keepFocus();
    memo.card.classList.remove('open');
    if (weatherOn) {
      weather.classList.add('off');
      undo.push(() => weather.classList.remove('off'));
      tempAttr($('weather-toggle'), 'aria-pressed', 'false');
    }
    c.spot(closeAll);
  },

  /** 위젯 버튼 고르기: 런처로 버튼 줄을 숨겼다 꺼내고 → 커스터마이징 창에서 버튼 하나를 뺐다 넣고 → 손잡이로 다른 줄에 옮김 (모양만 — 저장 안 함) */
  async customize(c) {
    ensureRevealed();
    const toggle = $('widget-toggle');
    const rows = [$('quick'), $('shortcuts')];
    // 진짜 숨기기는 저장되고 .tour에서는 그 CSS가 꺼져 있어서, 같은 모양(검색창 쪽으로 모이며 사라짐)을 직접 그린다
    const gone = (i) => ({ opacity: 0, translate: `0 ${i ? -26 : 26}px`, scale: '0.94' });
    const here = { opacity: 1, translate: '0 0', scale: '1' };
    const faded = { opacity: 0.12, translate: '0 0', scale: '0.9' };
    // 줄 전체가 아니라 버튼만 밝힌다 (줄은 화면 너비만큼 넓어서 띠처럼 보임)
    const btns = () => [...rows[0].children, ...q('.below-search-row').children, $('orbit-open')].filter((n) => n.offsetWidth);

    // ① 런처: 버튼 줄 숨기기 → 다시 꺼내기
    c.spot([$('search'), ...btns()]);
    await c.wait(400);
    await c.moveTo(toggle, 900);
    await c.press(toggle);
    tempAttr(toggle, 'aria-pressed', 'false');
    await Promise.all(rows.map((r, i) => c.anim(r, [here, gone(i)], { duration: 450 })));
    c.spot($('search'));
    await c.wait(1000);
    await c.press(toggle);
    tempAttr(toggle, 'aria-pressed', 'true');
    c.spot([$('search'), ...btns()]);
    await Promise.all(rows.map((r, i) => c.anim(r, [gone(i), here], { duration: 450 })));
    await c.wait(500);

    // ② 커스터마이징 창 열기
    const editBtn = $('widget-edit-open');
    await c.moveTo(editBtn, 700);
    await c.press(editBtn);
    const ui = previewWidgetEdit();
    if (!ui) return;
    undo.push(() => ui.close());
    keepFocus();
    await c.wait(350);
    c.spot([ui.pop, ...btns()]);
    await c.wait(500);

    // ③ 체크를 빼면 그 버튼이 흐려지고(실제로는 사라짐), 다시 체크하면 돌아온다
    const used = (list) => [...list.children].filter((n) => !n.classList.contains('off'));
    const pick = used(ui.lists.top).at(-1);
    if (pick) {
      const box = q('.we-check', pick);
      const btn = ui.nodes[pick.dataset.id];
      await c.moveTo(box, 800);
      await c.press(box);
      box.checked = false;
      pick.classList.add('off');
      undo.push(() => { box.checked = true; pick.classList.remove('off'); });
      await c.anim(btn, [here, faded], { duration: 400 });
      await c.wait(900);
      await c.press(box);
      box.checked = true;
      pick.classList.remove('off');
      await c.anim(btn, [faded, here], { duration: 400 });
      await c.wait(500);
    }

    // ④ 손잡이를 끌어 아래 줄 첫 버튼을 위 줄 끝으로 — 실제 버튼도 따라 옮긴다 (장이 바뀌면 제자리로)
    const mover = used(ui.lists.bottom)[0];
    if (!mover) return;
    const grip = q('.we-grip', mover);
    const node = ui.nodes[mover.dataset.id];
    const home = { parent: node.parentElement, next: node.nextSibling };
    await c.moveTo(grip, 800);
    await c.press(grip);
    const from = mover.getBoundingClientRect();
    const topBox = ui.lists.top.getBoundingClientRect();
    const last = ui.lists.top.lastElementChild?.getBoundingClientRect();
    const dx = topBox.left + 6 - from.left;
    const dy = (last ? last.bottom + 6 : topBox.top + 6) - from.top;
    const g = center(grip);
    await Promise.all([
      c.anim(mover, [{ translate: '0 0' }, { translate: `${dx}px ${dy}px` }], { duration: 1100 }),
      c.move(g.x + dx, g.y + dy, 1100),
    ]);
    mover.getAnimations().forEach((a) => a.cancel());
    ui.lists.top.append(mover);
    ui.rows.top.append(node);
    undo.push(() => home.parent.insertBefore(node, home.next));
    c.spot([ui.pop, ...btns()]);
  },

  /** 꾸미기: 메모 버튼 → 가짜 메모에 글이 써지고 → 스티커 창에서 스티커를 끌어 화면에 붙이고 → 누르면 표정이 바뀌고 → 그 메모 안에 쏙 (저장 안 함) */
  async decorate(c) {
    ensureRevealed();
    // ① 메모
    const memoBtn = $('memo-open');
    c.spot(memoBtn);
    await c.wait(300);
    await c.moveTo(memoBtn, 800);
    await c.press(memoBtn);
    const { card, body, wrap, target } = fakeMemo();
    c.spot([memoBtn, card]);
    await c.wait(500);
    c.spot(card);
    const text = '카오스 던전 2회\n가디언 토벌\n길드 출석 체크';
    for (let i = 1; i <= text.length; i += 1) { body.value = text.slice(0, i); await c.wait(45); }
    await c.wait(300);

    // ② 스티커 창 열기
    const btn = $('sticker-open');
    const tray = $('sticker-tray');
    c.spot(btn);
    await c.moveTo(btn, 900);
    await c.press(btn);
    if (tray.hidden) {
      btn.click();
      keepFocus();
      undo.push(() => { if (!tray.hidden) btn.click(); });
    }
    await c.wait(300);
    const pick = q('.sticker-pick', tray);
    c.spot([tray, card]);
    if (!pick) return;

    // ③ 스티커를 끌어 화면에 크게 붙인다
    await c.moveTo(pick, 700);
    await c.press(pick);
    const from = pick.getBoundingClientRect();
    const src = q('img', pick);
    const tall = src.naturalWidth ? from.width * (src.naturalHeight / src.naturalWidth) : from.height; // 창의 칸은 정사각형이라 그림 비율로 높이를 잰다
    const frame = el('span', { class: 'tour-sticker-frame' }); // 표정 그림은 불꽃이 밖으로 나와서 조금 넓게 밝힌다
    const img = fake(el('div', { class: 'tour-sticker' },
      el('img', { src: src.src, alt: '' }),
      el('img', { class: 'sticker-press', src: src.src.replace('.webp', '-press.webp'), alt: '' }),
      frame));
    Object.assign(img.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, zIndex: 45 });
    /** 스티커 가운데를 (x, y)에, scale배로 */
    const at = (x, y, scale) => ({ translate: `${x - from.left - from.width / 2}px ${y - from.top - tall / 2}px`, scale: String(scale) });
    const cardBox = card.getBoundingClientRect();
    const big = Math.min(250, innerHeight * 0.26) / tall;
    const sx = (cardBox.right + $('search').getBoundingClientRect().left) / 2; // 메모와 검색창 사이 빈 곳
    const sy = cardBox.top + cardBox.height / 2 + 60;
    const grip = tall * big * 0.36; // 커서가 얼굴을 가리지 않게 아래쪽을 잡는다
    const home = { translate: '0 0', scale: '1' };
    await Promise.all([c.anim(img, [home, at(sx, sy, big)], { duration: 1100 }), c.move(sx, sy + grip, 1100)]);
    c.spot(frame);
    await c.wait(500);

    // ④ 누르면 표정이 바뀐다 — 두 번 눌러 보여 준다
    for (const hold of [1000, 1000]) {
      await c.press(img);
      img.classList.add('pressed');
      await c.wait(hold);
      img.classList.remove('pressed');
      await c.wait(400);
    }

    // ⑤ 다시 끌어 메모 내용 칸에 — 칸 너비의 40%(세로로 긴 그림은 칸 높이 안)로 작아지며 쏙
    const box = wrap.getBoundingClientRect();
    const k = Math.min((box.width * 0.4) / from.width, (box.height * 0.75) / tall);
    const mx = box.right - box.width * 0.28;
    const my = box.top + box.height * 0.5;
    c.spot([card, frame]);
    target.classList.add('sticker-target'); // 끄는 동안 놓을 칸이 빛난다
    await Promise.all([
      c.anim(img, [at(sx, sy, big), at(mx, my, k * 1.25)], { duration: 900 }),
      c.move(mx, my + tall * k * 0.36, 900),
    ]);
    await c.anim(img, [at(mx, my, k * 1.25), at(mx, my, k * 0.85), at(mx, my, k)], { duration: 450 });
    target.classList.remove('sticker-target');
    c.spot(card);
  },

  /** 테마: 팔레트 버튼 → 테마를 고르면 화면 전체가 바뀜 (모양만 — 저장 안 함) */
  async theme(c) {
    ensureRevealed();
    const btn = $('skin-open');
    const pop = $('skin-pop');
    c.spot(btn);
    await c.wait(300);
    await c.moveTo(btn, 900);
    await c.press(btn);
    if (pop.hidden) {
      btn.click();
      undo.push(() => { if (!pop.hidden) btn.click(); });
    }
    await c.wait(300);
    c.spot(pop);
    const root = document.documentElement;
    undo.push(() => { root.dataset.skin = 'default'; root.dataset.theme = 'light'; });
    for (const [skin, theme] of [['kurzan', 'dark'], ['belionar', 'light'], ['default', 'light']]) {
      const item = q(`.skin-item[data-skin="${skin}"]`, pop);
      if (item) await c.moveTo(item, 650);
      await c.press(item || btn);
      root.dataset.skin = skin;
      root.dataset.theme = theme;
      await c.wait(1300);
    }
  },

  /** 즐겨찾기 • 북마크: Shift + 휠 ↓ → 카드 장면이 펼쳐지고, Shift + 휠 ↑ → 원래 화면으로 */
  async bookmarks(c) {
    ensureRevealed();
    const btn = $('orbit-open');
    c.spot(btn);
    await c.wait(300);
    await c.moveTo(btn, 900);
    c.keys(['Shift', '휠 ↓'], btn);
    await c.wait(1100);
    c.spot(null);
    await openGallery();
    // 여는 사이 안내가 닫혔으면(되돌리기 목록은 이미 지나감) 여기서 바로 닫고 멈춘다
    try { c.alive(); } catch (e) { closeGallery(); throw e; }
    undo.push(() => closeGallery());
    // 즐겨찾기 화면이 뒤 화면을 잠그면서 시연 층도 잠가 버리므로 다시 풀고, 안내 카드로 포커스를 돌린다
    Object.values(layer).forEach((n) => { n.inert = false; });
    $('ob-next').focus({ preventScroll: true });
    await c.wait(400);
    layer.keys.classList.remove('show');

    // 카드가 다 날아와 붙은 뒤 끄는 모습
    await c.wait(2200);
    c.keys(['Shift', '휠 ↑']);
    await c.wait(1300);
    closeGallery();
    await c.wait(600);
    layer.keys.classList.remove('show');
    keepFocus(); // 장면이 닫히며 여는 버튼으로 간 포커스를 안내 카드로
    c.spot(btn);
  },

  /** 시작하기: 원정대 패널의 "체험 모드" 띠 → 띠의 "API 키 넣기"(설정)를 누르는 모양 (설정 화면은 새 탭이라 열지 않음) */
  async start(c) {
    ensureRevealed();
    const panel = openPanel('panel-roster');
    // 긴 원정대 패널이 오른쪽 아래 설정 버튼을 덮어서 시연에서만 화면 왼쪽에 (사용자 결정, 2026-12-12)
    panel.style.translate = `${18 - panel.offsetLeft}px 0`;
    undo.push(() => { panel.style.translate = ''; });
    await c.wait(500);
    const band = q('.demo-notice', panel);
    c.spot(band || panel);
    await c.moveTo(band || panel, 900);
    await c.wait(900);
    const key = (band && q('button', band)) || $('open-options');
    c.spot(key);
    await c.moveTo(key, 700);
    await c.wait(200);
    await c.press(key);
    await c.wait(500);
    c.spot([key, $('open-options')]);
  },

  /** 도움말: ? 버튼 · ? 키 */
  async help(c) {
    const btn = $('help-open');
    c.spot(btn);
    await c.wait(300);
    await c.moveTo(btn, 900);
    c.keys(['?'], btn);
    await c.wait(300);
    await c.press(btn);
  },
};
