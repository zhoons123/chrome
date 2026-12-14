// 서비스 워커: 일정 알림 예약 · 바탕화면 알림 · 페이지 배너 · 주간 초기화 · 거래소 시세 · 경매장 관심 조건 30분 갱신 · 타이머 종료 알림 (prd.md F3, F4, F11, F17, F19)

import { KEYS, EVENT_TYPES, getSettings, getApiKey } from './lib/storage.js';
import { loadCalendar, getCachedCalendar } from './lib/data.js';
import { namesAt } from './lib/schedule.js';
import { ensureWeeklyReset } from './lib/checklist.js';
import { isEntered } from './lib/daily-checks.js';
import { refreshMarket, takeReachedTargets } from './lib/market.js';
import { refreshAuction, takeReachedAuctionTargets } from './lib/auction.js';
import { getTimer, saveTimer, finishTimer, doneMessage } from './lib/timer.js';
import { getNextDailyReset, getNextWeeklyReset, formatHM } from './lib/time.js';

const ALARM_DAILY = 'daily-refresh';
const ALARM_WEEKLY = 'weekly-reset';
const ALARM_MARKET = 'market-refresh'; // 거래소 관심 품목 시세 · 경매장 관심 조건 · 목표가 확인 (30분마다)
const ALARM_TIMER = 'timer-end'; // 타이머가 끝나는 시각 (prd.md F19)
const EVENT_PREFIX = 'event|'; // event|<종류>|<시작 ISO>

/* ───────── 고정 알람: 매일 06:00 일정 갱신 · 매주 수요일 06:00 초기화 ───────── */
async function setupFixedAlarms() {
  await chrome.alarms.create(ALARM_DAILY, { when: getNextDailyReset().getTime() + 60 * 1000, periodInMinutes: 24 * 60 });
  await chrome.alarms.create(ALARM_WEEKLY, { when: getNextWeeklyReset().getTime(), periodInMinutes: 7 * 24 * 60 });
  // 이미 있으면 그대로 둔다 — 브라우저를 켤 때마다 30분 주기가 처음부터 다시 시작되지 않게
  if (!(await chrome.alarms.get(ALARM_MARKET))) await chrome.alarms.create(ALARM_MARKET, { delayInMinutes: 1, periodInMinutes: 30 });
}

/* ───────── 일정 알림 예약 ───────── */
async function scheduleEventAlarms({ forceFetch = false } = {}) {
  // 이전 예약을 모두 지우고 새로 만든다 (설정이 바뀌어도 중복되지 않게)
  const all = await chrome.alarms.getAll();
  await Promise.all(all.filter((a) => a.name.startsWith(EVENT_PREFIX)).map((a) => chrome.alarms.clear(a.name)));

  let calendar;
  try {
    calendar = (await loadCalendar({ force: forceFetch })).data;
  } catch (err) {
    // API 키가 없거나 점검 중이면 조용히 넘어간다 — 다음 06:00이나 설정 변경 때 다시 시도
    console.warn('[ARKive] 일정 갱신 실패:', err.code || err.message);
    return;
  }

  const settings = await getSettings();
  // 모든 종류가 같은 "N분 전" — 카오스게이트도 (사용자 결정, 2026-12-07 — 예전엔 카오스게이트만 5분 전 고정)
  const lead = Math.max(1, Number(settings.leadMinutes) || 10) * 60 * 1000;
  const now = Date.now();
  const horizon = getNextDailyReset().getTime() + 24 * 60 * 60 * 1000; // 내일 06:00 이후 하루까지

  const seen = new Set();
  for (const entry of calendar) {
    if (!settings.notify[entry.type]) continue;
    for (const iso of entry.times) {
      const start = new Date(iso).getTime();
      const when = start - lead;
      const name = `${EVENT_PREFIX}${entry.type}|${iso}`;
      if (when <= now || start > horizon || seen.has(name)) continue;
      seen.add(name);
      await chrome.alarms.create(name, { when });
    }
  }
}

/* ───────── 알람이 울렸을 때 ───────── */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_DAILY) {
    await scheduleEventAlarms({ forceFetch: true });
    return;
  }
  if (alarm.name === ALARM_WEEKLY) {
    await ensureWeeklyReset();
    return;
  }
  if (alarm.name === ALARM_MARKET) {
    await refreshMarketAndNotify();
    return;
  }
  if (alarm.name === ALARM_TIMER) {
    await checkTimer();
    return;
  }
  if (alarm.name.startsWith(EVENT_PREFIX)) {
    const [, type, iso] = alarm.name.split('|');
    // 오늘의 일정에서 "오늘 입장"을 체크한 종류는 다음 05:55까지 알리지 않는다
    if (await isEntered(type)) return;
    await announceEvent(type, iso);
  }
});

async function announceEvent(type, iso) {
  const meta = EVENT_TYPES[type];
  if (!meta) return;
  const start = new Date(iso);
  // 알람이 늦게 울렸으면(브라우저가 잠들어 있던 경우 등) 이미 시작한 일정은 알리지 않는다
  if (start.getTime() <= Date.now()) return;

  const calendar = (await getCachedCalendar())?.data || [];
  const names = namesAt(calendar, type, start);
  const minutes = Math.max(1, Math.round((start - Date.now()) / 60000));
  const title = `${meta.emoji} ${meta.label} ${minutes}분 뒤 시작`;
  const message = `${formatHM(start)} 시작${names.length ? ` · ${names.join(', ')}` : ''}`;

  await chrome.notifications.create(`notify|${type}|${iso}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title,
    message,
    priority: 1,
  });

  const settings = await getSettings();
  if (settings.pageBanner) await showPageBanner({ key: `${type}|${iso}`, title, message, startAt: start.getTime() });
}

/* ───────── 거래소 시세 · 목표가 알림 (prd.md F11) ───────── */
/** 30분마다: 관심 품목 시세를 받고 목표가를 확인한다. 키가 없으면(체험 모드) 아무것도 하지 않는다 */
async function refreshMarketAndNotify() {
  if (!(await getApiKey())) return;
  try {
    // 알람 간격(30분)보다 조금 짧게 — 새 탭이 29분 전에 받았다고 한 번 건너뛰어 1시간이 되지 않게
    await refreshMarket({ maxAge: 25 * 60 * 1000 });
  } catch (err) {
    console.warn('[ARKive] 거래소 시세 갱신 실패:', err.code || err.message);
  }
  await notifyMarketTargets();
  // 경매장 관심 조건도 같은 30분 알람에서 (prd.md F17) — 조건 하나에 API 1회
  try {
    await refreshAuction({ maxAge: 25 * 60 * 1000 });
  } catch (err) {
    console.warn('[ARKive] 경매장 갱신 실패:', err.code || err.message);
  }
  await notifyAuctionTargets();
}

/** 경매장 관심 조건의 가장 싼 즉시 구매가가 목표 이하로 새로 내려가면 알림 한 번 (거래소 목표가와 같은 설정 · 배너) */
async function notifyAuctionTargets() {
  if (!(await getApiKey())) return;
  const settings = await getSettings();
  if (!settings.marketAlert) return;
  const reached = await takeReachedAuctionTargets();
  const gold = (n) => n.toLocaleString('ko-KR');
  for (const w of reached) {
    const key = `auction|${w.id}|${w.target.price}`;
    const title = `💎 경매장 목표가 도달`;
    const message = `${w.label} · 즉시 구매가 ${gold(w.lowest)}골드 (목표 ${gold(w.target.price)}골드 이하)`;
    await chrome.notifications.create(key, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 1,
    });
    if (settings.pageBanner) await showPageBanner({ kind: 'market', key, title, message, side: `${gold(w.lowest)}G` });
  }
}

/** 목표가에 새로 닿은 품목마다 바탕화면 알림 한 번 (같은 목표로는 다시 알리지 않음) */
async function notifyMarketTargets() {
  if (!(await getApiKey())) return;
  const settings = await getSettings();
  if (!settings.marketAlert) return;
  const reached = await takeReachedTargets();
  for (const item of reached) {
    const dir = item.target.dir === 'above' ? '이상' : '이하';
    const gold = (n) => n.toLocaleString('ko-KR');
    const key = `market|${item.id}|${item.target.dir}|${item.target.price}`;
    const title = `💰 ${item.name} 목표가 도달`;
    const message = `지금 최저가 ${gold(item.price)}골드 · 목표 ${gold(item.target.price)}골드 ${dir}`;
    await chrome.notifications.create(key, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 1,
    });
    // 보고 있는 웹페이지에도 배너 카드 (사용자 결정, 2026-12-08) — 일정 배너와 같은 "웹페이지 배너" 설정을 따른다.
    // 시작 시각이 없으니 남은 시간 대신 현재 최저가를 보여 주고, 일정 카드 밑에 놓인다
    if (settings.pageBanner) {
      await showPageBanner({ kind: 'market', key, title, message, side: `${gold(item.price)}G` });
    }
  }
}

/* ───────── 타이머 (prd.md F19) ───────── */
const SHORT_TIMER_MS = 25 * 1000; // 크롬 알람은 30초보다 짧게 못 맞춘다 — 그보다 짧으면 서비스 워커가 깨어 있는 동안 직접 잰다
let shortTimer = null;
let timerCheck = Promise.resolve();

/** 저장된 타이머에 맞춰 알람을 다시 건다 (시작 · 일시정지 · 더하기 · 초기화 때마다) */
async function syncTimerAlarm() {
  clearTimeout(shortTimer);
  await chrome.alarms.clear(ALARM_TIMER);
  const timer = await getTimer();
  if (timer.status !== 'running') return;
  await chrome.alarms.create(ALARM_TIMER, { when: timer.endAt });
  const left = timer.endAt - Date.now();
  if (left <= SHORT_TIMER_MS) shortTimer = setTimeout(checkTimer, Math.max(0, left));
}

/** 끝났으면 알림 한 번 — 알람 · 짧은 타이머 · 새 탭이 거의 동시에 물어봐도 차례로 처리해 두 번 알리지 않는다 */
function checkTimer() {
  timerCheck = timerCheck.then(announceTimer).catch((err) => console.warn('[ARKive] 타이머 알림 실패:', err.message));
  return timerCheck;
}

async function announceTimer() {
  const done = finishTimer(await getTimer());
  if (!done) return;
  await saveTimer(done); // 열려 있는 새 탭은 이 저장을 보고 화면 위쪽 알림창을 띄운다 (newtab/timer-view.js)
  const key = `timer|${done.doneAt}`;
  const title = '⏰ 타이머 종료';
  const message = doneMessage(done);
  await chrome.notifications.create(key, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title,
    message,
    priority: 1,
  });
  const settings = await getSettings();
  if (settings.pageBanner) await showPageBanner({ kind: 'timer', key, title, message, side: formatHM(new Date(done.doneAt)) });
}

/** 각 창에서 보고 있는 탭에 배너를 띄운다 (content/banner.js) */
async function showPageBanner(payload) {
  const tabs = await chrome.tabs.query({ active: true });
  await Promise.all(tabs.map((tab) =>
    chrome.tabs.sendMessage(tab.id, { type: 'loa-banner', ...payload })
      // chrome:// 페이지나 설치 전에 열린 탭에는 content script가 없다 — 무시
      .catch(() => {})));
}

/* ───────── 시작 · 설치 · 설정 변경 ───────── */
async function bootstrap() {
  await syncTimerAlarm(); // 네트워크를 기다리는 일정 갱신보다 먼저
  await ensureWeeklyReset();
  await setupFixedAlarms();
  await scheduleEventAlarms();
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await bootstrap();
  // 처음 설치했으면 API 키를 넣을 수 있게 설정 화면을 연다
  if (reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(bootstrap);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[KEYS.SETTINGS] || changes[KEYS.API_KEY]) scheduleEventAlarms();
  if (changes[KEYS.TIMER]) syncTimerAlarm();
});

/* 팝업의 "테스트 알림" 버튼용 */
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'loa-test-notification') {
    const start = new Date(Date.now() + 10 * 60 * 1000);
    announceEvent('adventureIsland', start.toISOString()).then(() => sendResponse({ ok: true }));
    return true; // 비동기 응답
  }
  // 새 탭에서 시세를 받았거나 목표가를 바꿨을 때 — 알림은 서비스 워커에서만 보낸다
  if (msg?.type === 'loa-market-targets') {
    notifyMarketTargets().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === 'loa-auction-targets') {
    notifyAuctionTargets().then(() => sendResponse({ ok: true }));
    return true;
  }
  // 새 탭에서 타이머가 0이 된 순간 — 정말 끝났는지는 저장된 값으로 다시 확인한다
  if (msg?.type === 'loa-timer-check') {
    checkTimer().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === 'loa-reschedule') {
    scheduleEventAlarms({ forceFetch: true }).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
