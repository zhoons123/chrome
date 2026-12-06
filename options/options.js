// 설정 화면: API 키 · 대표 캐릭터 · 알림 설정 (prd.md F6)

import { KEYS, EVENT_TYPES, getApiKey, getSettings, saveSettings, setValue } from '../lib/storage.js';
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
  $('market-alert').checked = settings.marketAlert;
  weatherPlace = settings.location;
  showPlace();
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
  setStatus('저장했어요. 새 탭을 열면 바로 반영돼요.', 'ok');
});

load();
