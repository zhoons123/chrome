// chrome.storage.local 읽기/쓰기와 키 이름을 한곳에 모은다.
// API 키가 다른 PC로 복사되지 않도록 sync가 아닌 local만 사용한다.

export const KEYS = Object.freeze({
  API_KEY: 'apiKey',
  SETTINGS: 'settings',
  CACHE_ROSTER: 'cache.roster',
  CACHE_CALENDAR: 'cache.calendar',
  CACHE_PATCH: 'cache.patch',
  CACHE_PATCH_JOBS: 'cache.patchJobs', // 최신 패치의 직업별 변경 항목 { savedAt, data: { patchId, url, jobs: { 직업: [항목] } } } — 밸패 직업 모달 (F5)
  CACHE_JOB_ICONS: 'cache.jobIcons', // 밸패 사이트 응답의 직업 아이콘 { savedAt, data: { 직업 이름: 'data:image/...' } } — 원정대 목록(F3 모달)에 씀
  RAID_CHECKS: 'raidChecks',
  LAST_WEEKLY_RESET: 'lastWeeklyResetAt',
  SHORTCUTS: 'shortcuts',
  SHORTCUTS_SEED_CLEANED: 'shortcutsSeedCleaned', // 예전에 자주 방문한 사이트로 저절로 채운 바로가기를 지웠는지 (한 번만, 2026-12-11)
  SEARCH_HISTORY: 'searchHistory', // 더 이상 쓰지 않음 — 이전 버전 기록을 지울 때만 사용
  PANEL_PINS: 'panelPins', // 압핀으로 고정한 패널 위치 { 패널 id: { left, top } }
  DAILY_CHECKS: 'dailyChecks', // 오늘의 일정 입장 체크 { 종류: 알림을 다시 켤 시각(ms) }
  CACHE_WEATHER: 'cache.weather', // 날씨 위젯 (F9) — { savedAt, data, location }
  UMBRELLA_HIDDEN_DAY: 'umbrellaHiddenDay', // 우산 말풍선을 X로 닫은 KST 날짜 ('2026-12-05')
  WEATHER_PIN: 'weatherPin', // 압핀으로 고정한 날씨 위젯 위치 { left, top } — 없으면 왼쪽 위 기본 자리
  SHORTCUT_CATEGORIES: 'shortcutCategories', // 즐겨찾기 • 북마크에서 만든 카테고리 이름 목록 (바로가기를 담는 폴더, prd.md F10)
  GALLERY_FOLDER_ORDER: 'galleryFolderOrder', // 즐겨찾기 • 북마크 폴더 버튼 순서 (끌어서 바꾼 순서, "전체"는 늘 맨 앞이라 빠짐)
  WEATHER_HIDDEN: 'weatherHidden', // 온도계 버튼으로 날씨 위젯을 끈 상태 (true면 숨김, 기본 켜짐)
  MARKET_WATCH: 'marketWatch', // 거래소 관심 품목 [{ id, name, grade, bundleCount, categoryCode, target, notifiedFor }] (prd.md F11)
  CACHE_MARKET: 'cache.market', // 관심 품목 시세 { savedAt, data: { 품목 id: { currentMinPrice, yDayAvgPrice, stats, statsDay } } }
  CACHE_MARKET_OPTIONS: 'cache.marketOptions', // 거래소 큰 분류 목록 (하루 동안 다시 받지 않음)
  AUCTION_WATCH: 'auctionWatch', // 경매장 관심 조건 [{ id, label, query, target: { price } | null, notifiedFor }] (prd.md F17, lib/auction.js)
  CACHE_AUCTION: 'cache.auction', // 관심 조건의 가장 싼 즉시 구매가 { savedAt, data: { 조건 id: { lowest, total } } } (30분)
  CACHE_AUCTION_OPTIONS: 'cache.auctionOptions', // 경매장 검색 조건 코드 (하루 동안 다시 받지 않음)
  CACHE_ARMORY: 'cache.armory', // 캐릭터 상세 모달의 전투정보실 { 이름: { savedAt, data: { image, arkPassive, gems, engravings } } } (6시간)
  GUESTBOOK_TEXT: 'guestbookText', // 영지방명록 액자 문구 { title, greeting } — 비면 처음 문구 (prd.md F14, newtab/guestbook-view.js)
  GOOGLE_FAVORITE_APPS: 'googleFavoriteApps', // Google 앱 창의 "내 즐겨찾기" 순서 [앱 id] — 없으면 data/google-apps.js의 처음 9개 (prd.md F16, newtab/google-bar.js)
  STICKERS: 'stickers', // 붙인 스티커 [{ id, kind: 1~18, left, top, width?, rot?, memo?: 메모 id(메모 안이면 left · top은 그 내용 칸 기준), outWidth?: 메모에 들어가기 전 너비 }] — 압핀 없이 늘 그 자리 (prd.md F15, newtab/sticker-view.js)
  MEMOS: 'memos', // 메모 카드 여러 장 [{ id, title, body, pin: { left, top, closed? } | null, size: { width, height } | null, min?: true(최소화), format?: { font, size, color, bold, italic, underline, strike } }] (prd.md F12, newtab/memo.js)
  MEMO_RECENT_EMOJIS: 'memoRecentEmojis', // 메모 이모지 창의 최근 쓴 이모지 (최대 24개, newtab/memo-tools.js)
  MEMO: 'memo', // 더 이상 쓰지 않음 — 예전 한 장짜리 메모 { title, body }를 MEMOS로 옮길 때만
  MEMO_PIN: 'memoPin', // 더 이상 쓰지 않음 — 예전 메모 압핀 위치 (MEMOS로 옮길 때만)
  MEMO_SIZE: 'memoSize', // 더 이상 쓰지 않음 — 예전 메모 크기 (MEMOS로 옮길 때만)
  WIDGET_LAYOUT: 'widgetLayout', // 위젯 버튼 순서와 숨긴 버튼 { top: [id], bottom: [id], off: [id] } (prd.md F20, newtab/launcher-view.js)
  WIDGET_BUTTONS_HIDDEN: 'widgetButtonsHidden', // 런처로 위젯 버튼 줄을 숨긴 상태 (true면 숨김, 기본 보임)
  ONBOARDED: 'onboarded', // 처음 설치 안내를 봤는지 (true면 다시 띄우지 않음, prd.md F18, newtab/help-view.js)
  CHARACTER_DAILIES: 'characterDailies', // 캐릭터별 일일/주간 숙제 { 이름: { done: { 숙제 id: 체크한 기간의 시작 시각(ms) } } } (prd.md F3, lib/daily-content.js)
});

/** 알림 종류 — 캘린더의 CategoryName과 연결된다 (lib/loa-api.js) */
export const EVENT_TYPES = Object.freeze({
  adventureIsland: { label: '모험섬', emoji: '🏝️' },
  fieldBoss: { label: '필드보스', emoji: '🐲' },
  chaosGate: { label: '카오스게이트', emoji: '🌀' },
});

/** 일정 알림을 몇 분 전에 보낼지 고를 수 있는 값 (옵션 화면 · 오늘의 일정 패널 공통) */
export const LEAD_MINUTE_CHOICES = Object.freeze([1, 3, 5, 10, 15, 30]);

export const DEFAULT_SETTINGS = Object.freeze({
  mainCharacter: '',
  notify: { adventureIsland: true, fieldBoss: true, chaosGate: false },
  leadMinutes: 10,
  pageBanner: true,
  marketAlert: true, // 거래소 · 경매장 목표가 바탕화면 알림 (prd.md F11 · F17)
  location: null, // 날씨 지역 { name, lat, lon } — 없으면 서울 (lib/weather-api.js DEFAULT_LOCATION)
});

export async function getValue(key, fallback = null) {
  const result = await chrome.storage.local.get(key);
  return result[key] ?? fallback;
}

export async function setValue(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

export async function getApiKey() {
  return String(await getValue(KEYS.API_KEY, '')).trim();
}

/** 저장된 설정에 기본값을 채워서 돌려준다 (새 설정 항목이 생겨도 깨지지 않게) */
export async function getSettings() {
  const saved = await getValue(KEYS.SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    notify: { ...DEFAULT_SETTINGS.notify, ...(saved.notify || {}) },
  };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch, notify: { ...current.notify, ...(patch.notify || {}) } };
  await setValue(KEYS.SETTINGS, next);
  return next;
}

/**
 * 로그아웃 때 지우는 값 — API 키와 그 계정(대표 캐릭터)에 딸린 데이터 (prd.md F6 "로그아웃").
 * 게임 일정 캐시도 지워야 서비스 워커가 키 없이 남은 일정으로 알림을 다시 예약하지 않는다.
 * 메모 · 바로가기 · 날씨 · 거래소 관심 품목 · 알림 설정은 계정과 상관없어 남긴다.
 */
const ACCOUNT_KEYS = Object.freeze([
  KEYS.API_KEY, KEYS.CACHE_ROSTER, KEYS.CACHE_ARMORY, KEYS.RAID_CHECKS, KEYS.CHARACTER_DAILIES, KEYS.CACHE_CALENDAR,
]);

export async function logout() {
  await chrome.storage.local.remove([...ACCOUNT_KEYS]);
  await saveSettings({ mainCharacter: '' });
}

/** 캐시 읽기: { savedAt, data, ... } 형태로 저장된 값 */
export async function getCache(key) {
  return getValue(key, null);
}

export async function setCache(key, data, extra = {}) {
  const entry = { savedAt: Date.now(), data, ...extra };
  await setValue(key, entry);
  return entry;
}
