// 영지방명록 액자 문구 고치기 (prd.md F14): 띠 오른쪽 연필 버튼 → 명판 · 인사말 입력칸 + 취소 · 저장
// 액자(.gb-frame)는 배경 층 안이라 누를 수 없으므로, 버튼과 창은 newtab.html의 .gb-edit로 따로 띄운다
import { KEYS, getValue, setValue } from '../lib/storage.js';

const DEFAULT_TEXT = Object.freeze({ title: '로아보드', greeting: '오셨군요, 모험가님.' });
const MAX = { title: 12, greeting: 40 };

/** 저장값을 정리: 글자가 아니거나 비면 처음 문구, 길이는 입력칸과 같게 자른다 */
function normalize(saved) {
  const pick = (key) => {
    const v = typeof saved?.[key] === 'string' ? saved[key].trim().slice(0, MAX[key]) : '';
    return v || DEFAULT_TEXT[key];
  };
  return { title: pick('title'), greeting: pick('greeting') };
}

export async function setupGuestbookText() {
  const frame = document.querySelector('.gb-frame');
  const btn = document.getElementById('gb-edit-open');
  const form = document.getElementById('gb-edit-form');
  if (!frame || !btn || !form) return;
  const titleEl = frame.querySelector('.gb-plate span');
  const greetEl = frame.querySelector('.gb-band span');
  const titleInput = document.getElementById('gb-edit-title');
  const greetInput = document.getElementById('gb-edit-greeting');
  let text = { ...DEFAULT_TEXT };

  const apply = (next) => {
    text = normalize(next);
    titleEl.textContent = text.title;
    greetEl.textContent = text.greeting;
    frame.classList.add('ready'); // 저장된 문구를 넣기 전에는 글자를 숨겨 처음 문구가 깜빡이지 않게
  };

  const open = () => {
    titleInput.value = text.title;
    greetInput.value = text.greeting;
    form.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    titleInput.focus();
    titleInput.select();
  };
  const close = (refocus = true) => {
    if (form.hidden) return;
    form.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  };

  btn.addEventListener('click', () => (form.hidden ? open() : close()));
  document.getElementById('gb-edit-cancel').addEventListener('click', () => close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = normalize({ title: titleInput.value, greeting: greetInput.value });
    apply(next);
    close();
    await setValue(KEYS.GUESTBOOK_TEXT, next);
  });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!form.hidden && !e.target.closest('.gb-edit')) close(false);
  });
  // 다른 새 탭에서 고친 문구도 바로 반영
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEYS.GUESTBOOK_TEXT]) apply(changes[KEYS.GUESTBOOK_TEXT].newValue);
  });

  try {
    apply(await getValue(KEYS.GUESTBOOK_TEXT, null));
  } catch {
    apply(null); // 저장소를 못 읽어도 처음 문구는 보이게
  }
}
