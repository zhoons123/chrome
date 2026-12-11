// 설정 화면: API 키 · 대표 캐릭터 · 알림 설정 (prd.md F6)

import { KEYS, EVENT_TYPES, getApiKey, getSettings, saveSettings, setValue, logout } from '../lib/storage.js';
import { getSiblings, errorMessage } from '../lib/loa-api.js';
import { searchPlaces, DEFAULT_LOCATION } from '../lib/weather-api.js';

const $ = (id) => document.getElementById(id);

/** 날씨 지역 — 검색 결과에서 고르면 바뀌고, 저장할 때 설정에 들어간다 (prd.md F9) */
let weatherPlace = null;
let placeResults = [];

function showPlace() {
  $('place-current').textContent = (weatherPlace || DEFAULT_LOCATION).name;
}

async function onPlaceSearch() {
  const select = $('place-results');
  setStatus('지역을 찾는 중…');
  try {
    placeResults = await searchPlaces($('place-query').value);
  } catch (err) {
    return setStatus(err.message, 'err');
  }
  if (!placeResults.length) {
    select.hidden = true;
    return setStatus('지역을 찾지 못했어요. 시·군 이름이나 영어 이름으로 찾아보세요.', 'err');
  }
  select.replaceChildren(...placeResults.map((p, i) => {
    const option = document.createElement('option');
    option.value = String(i);
    option.textContent = p.label;
    return option;
  }));
  select.hidden = false;
  pickPlace(0);
  setStatus('목록에서 고른 뒤 저장을 눌러 주세요.');
}

function pickPlace(index) {
  const p = placeResults[index];
  if (!p) return;
  weatherPlace = { name: p.name, lat: p.lat, lon: p.lon };
  showPlace();
}

$('place-search').addEventListener('click', onPlaceSearch);
$('place-query').addEventListener('keydown', (e) => {
  // 폼 전체가 저장되지 않게 Enter는 검색으로
  if (e.key === 'Enter') {
    e.preventDefault();
    onPlaceSearch();
  }
});
$('place-results').addEventListener('change', (e) => pickPlace(Number(e.target.value)));

/** 마지막으로 저장된 입력 — 지금 입력과 다르면 저장하지 않은 것 (홈으로 버튼) */
let savedSnapshot = '';
const snapshot = () => JSON.stringify(readForm());
const isDirty = () => snapshot() !== savedSnapshot;

function setStatus(text, kind = '') {
  $('status').textContent = text;
  $('status').className = `status ${kind}`;
}

async function load() {
  const [apiKey, settings] = await Promise.all([getApiKey(), getSettings()]);
  $('api-key').value = apiKey;
  $('main-character').value = settings.mainCharacter;
  $('logout-row').hidden = !apiKey;
  for (const type of Object.keys(EVENT_TYPES)) $(`notify-${type}`).checked = Boolean(settings.notify[type]);
  $('lead-minutes').value = String(settings.leadMinutes);
  $('page-banner').checked = settings.pageBanner;
  $('market-alert').checked = settings.marketAlert;
  weatherPlace = settings.location;
  showPlace();
  savedSnapshot = snapshot();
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
      marketAlert: $('market-alert').checked,
      location: weatherPlace,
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
  $('logout-row').hidden = !apiKey;
  savedSnapshot = snapshot();
  setStatus('저장했어요. 새 탭을 열면 바로 반영돼요.', 'ok');
});

// 홈으로: 저장하지 않은 변경이 있으면 이동하지 않고 안내, 아니면 이 탭을 새 탭 화면으로 (prd.md F6)
$('go-home').addEventListener('click', async () => {
  if (isDirty()) {
    setStatus('저장 후 이동해주세요.', 'err');
    return;
  }
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id != null) await chrome.tabs.update(tab.id, { url: 'chrome://newtab/' });
  else location.href = chrome.runtime.getURL('newtab/newtab.html'); // 탭이 아닌 곳에서 열렸을 때
});

/* ───────── 로그아웃 (prd.md F6): 확인 창 → API 키와 계정 데이터 지우기 ───────── */

/** "로그아웃하시겠습니까?" — 로그아웃을 고르면 true */
function confirmLogout() {
  const dialog = $('logout-confirm');
  return new Promise((resolve) => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.showModal();
    dialog.querySelector('[value="cancel"]').focus(); // 실수로 Enter를 눌러도 로그아웃되지 않게
  });
}

// 확인 창 바깥(어두운 배경)을 누르면 취소
$('logout-confirm').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.close('cancel');
});

$('logout').addEventListener('click', async () => {
  if (!(await confirmLogout())) return;
  await logout();
  $('api-key').value = '';
  $('main-character').value = '';
  $('logout-row').hidden = true;
  savedSnapshot = snapshot(); // 로그아웃으로 저장된 값이 바뀌었으므로
  setStatus('로그아웃했어요. 새 탭은 체험 모드로 보여요.', 'ok');
});

load();
