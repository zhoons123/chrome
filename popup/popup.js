// 팝업: 다음 일정 미리 보기 · 알림 빠른 켜기/끄기 (prd.md F6)

import { el, replaceChildren } from '../lib/dom.js';
import { EVENT_TYPES, getSettings, saveSettings } from '../lib/storage.js';
import { getCachedCalendar, loadCalendar } from '../lib/data.js';
import { upcomingByType } from '../lib/schedule.js';
import { formatHM, formatRemaining } from '../lib/time.js';
import { errorMessage } from '../lib/loa-api.js';

const $ = (id) => document.getElementById(id);

async function renderNext() {
  let cache = await getCachedCalendar();
  try {
    cache = await loadCalendar();
  } catch (err) {
    if (!cache) {
      replaceChildren($('next'), el('li', { class: 'empty' }, errorMessage(err)));
      return;
    }
  }
  const now = new Date();
  const rows = upcomingByType(cache.data, now)
    .filter((g) => g.times.length)
    .map((g) => el('li', {},
      el('span', {}, `${g.emoji} ${g.label}`),
      el('span', { class: 'time' }, `${formatHM(g.times[0])} (${formatRemaining(g.times[0] - now)} 뒤)`)));
  replaceChildren($('next'), rows.length ? rows : el('li', { class: 'empty' }, '오늘 남은 일정이 없어요'));
}

async function setupToggles() {
  const settings = await getSettings();
  for (const type of Object.keys(EVENT_TYPES)) {
    const box = $(`notify-${type}`);
    box.checked = Boolean(settings.notify[type]);
    box.addEventListener('change', () => saveSettings({ notify: { [type]: box.checked } }));
  }
  $('page-banner').checked = settings.pageBanner;
  $('page-banner').addEventListener('change', (e) => saveSettings({ pageBanner: e.target.checked }));
}

$('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('test').addEventListener('click', async () => {
  $('test').disabled = true;
  await chrome.runtime.sendMessage({ type: 'loa-test-notification' });
  $('test').textContent = '보냈어요! (바탕화면 · 페이지 배너 확인)';
});

setupToggles();
renderNext();
