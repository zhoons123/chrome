// 설정 화면: API 키 · 대표 캐릭터 · 알림 설정 (prd.md F6)

import { KEYS, EVENT_TYPES, getApiKey, getSettings, saveSettings, setValue } from '../lib/storage.js';
import { getSiblings, errorMessage } from '../lib/loa-api.js';

const $ = (id) => document.getElementById(id);

// 문 열림 효과 설정은 새 탭이 첫 화면 전에 동기로 읽어야 해서 chrome.storage가 아닌 localStorage에 둔다.
// 확장 프로그램 페이지끼리는 localStorage를 함께 쓴다. 키 이름은 newtab/door-init.js와 같아야 한다.
const DOOR_MODE_KEY = 'loa-newtab-door';
const DOOR_MODES = ['daily', 'always', 'off'];

function setStatus(text, kind = '') {
  $('status').textContent = text;
  $('status').className = `status ${kind}`;
}

async function load() {
  const [apiKey, settings] = await Promise.all([getApiKey(), getSettings()]);
  $('api-key').value = apiKey;
  $('main-character').value = settings.mainCharacter;
  for (const type of Object.keys(EVENT_TYPES)) $(`notify-${type}`).checked = Boolean(settings.notify[type]);
  $('lead-minutes').value = String(settings.leadMinutes);
  $('page-banner').checked = settings.pageBanner;
  const door = localStorage.getItem(DOOR_MODE_KEY);
  $('door-mode').value = DOOR_MODES.includes(door) ? door : 'daily';
}

function readForm() {
  const notify = {};
  for (const type of Object.keys(EVENT_TYPES)) notify[type] = $(`notify-${type}`).checked;
  return {
    apiKey: $('api-key').value.trim(),
    settings: {
      mainCharacter: $('main-character').value.trim(),
      notify,
      leadMinutes: Number($('lead-minutes').value),
      pageBanner: $('page-banner').checked,
    },
  };
}

$('toggle-key').addEventListener('click', () => {
  const input = $('api-key');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  $('toggle-key').textContent = show ? '숨기기' : '보기';
});

$('test').addEventListener('click', async () => {
  const { apiKey, settings } = readForm();
  if (!apiKey) return setStatus('API 키를 입력해 주세요.', 'err');
  if (!settings.mainCharacter) return setStatus('대표 캐릭터 이름을 입력해 주세요.', 'err');
  setStatus('확인하는 중…');
  try {
    const list = await getSiblings(settings.mainCharacter, apiKey);
    const main = list.find((c) => c.name === settings.mainCharacter);
    const count = main ? list.filter((c) => c.server === main.server).length : list.length;
    setStatus(`연결 성공! ${main?.server ?? ''} 원정대 캐릭터 ${count}명을 찾았어요.`, 'ok');
  } catch (err) {
    setStatus(errorMessage(err), 'err');
  }
});

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { apiKey, settings } = readForm();
  await setValue(KEYS.API_KEY, apiKey);
  await saveSettings(settings);
  localStorage.setItem(DOOR_MODE_KEY, $('door-mode').value);
  setStatus('저장했어요. 새 탭을 열면 바로 반영돼요.', 'ok');
});

load();
