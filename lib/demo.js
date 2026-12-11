// 체험 모드 샘플 데이터 (prd.md F8)
// API 키가 없는 사람(공모전 심사위원 등)도 설치하자마자 위젯을 모두 볼 수 있게 새 탭에서만 쓴다.
// 서비스 워커·팝업은 이 데이터를 쓰지 않는다 → 가짜 일정으로 알림이 예약되지 않는다.
// 캐릭터 이름은 지어낸 것이고, 직업 이름은 밸패 배지가 보이도록 실제 직업 이름을 쓴다.

import { getLastDailyReset, hourlyStartsOfDay, kstDateKey } from './time.js';
import { CHAOS_GATE_NAME } from './schedule.js';
import { squashName, sortHits } from './market.js';

const HOUR = 60 * 60 * 1000;

/** 샘플 원정대 8명 — 아이템 레벨 내림차순 (실제 원정대 응답과 같은 모양) */
export const DEMO_ROSTER = Object.freeze([
  { name: '새벽노래', server: '체험', className: '바드', itemLevel: 1755.83, combatPower: 3912.45 },
  { name: '붉은폭풍', server: '체험', className: '버서커', itemLevel: 1721.67, combatPower: 3540.12 },
  { name: '별빛마법사', server: '체험', className: '소서리스', itemLevel: 1712.5, combatPower: 3388.7 },
  { name: '그림자칼날', server: '체험', className: '블레이드', itemLevel: 1700, combatPower: 3120.04 },
  { name: '은빛맹세', server: '체험', className: '홀리나이트', itemLevel: 1684.17, combatPower: 2870.33 },
  { name: '카드한장', server: '체험', className: '아르카나', itemLevel: 1672.5, combatPower: 2655.9 }, // 상위 6명이 모두 레이드 3개 이상 → 숙제 18개
  { name: '바람결', server: '체험', className: '기상술사', itemLevel: 1640, combatPower: 2401.18 },
  { name: '심연사냥꾼', server: '체험', className: '데빌헌터', itemLevel: 1610, combatPower: 2210.5 },
]);

/** 처음부터 몇 개는 체크돼 있어야 진행률 링 · 완료 카드가 바로 보인다 */
const DEMO_START_CHECKS = {
  새벽노래: { belgardin: true, serka: true, 'final-act': true }, // 이번 주 3개를 다 끝낸 캐릭터 (성당은 잠김)
  붉은폭풍: { serka: true, 'final-act': true },
  별빛마법사: { serka: true },
};

/**
 * 저장하지 않는 체크 저장소 — newtab.js의 checkStore와 같은 모양({ get, toggle }).
 * 새 탭을 다시 열면 처음 상태로 돌아간다.
 */
export function createDemoCheckStore() {
  let checks = structuredClone(DEMO_START_CHECKS);
  return {
    async get() {
      return structuredClone(checks);
    },
    async toggle(characterName, raidId) {
      const mine = { ...(checks[characterName] || {}) };
      if (mine[raidId]) delete mine[raidId];
      else mine[raidId] = true;
      checks = { ...checks, [characterName]: mine };
      return Boolean(mine[raidId]);
    },
  };
}

/* ───────── 캐릭터 상세 모달의 전투정보실 체험 (prd.md F3) ─────────
 * lib/loa-api.js getArmory()와 같은 모양. 캐릭터 모습은 지어낼 수 없어 그림 없이(image: null) 자리만 보여 준다.
 * 이름은 실제 게임 용어를 쓰지만 값은 샘플이다 (직업과 맞지 않을 수 있음).
 */
const DEMO_ENGRAVINGS = [
  { name: '원한', grade: '유물', level: 4, stone: 2 },
  { name: '예리한 둔기', grade: '유물', level: 4, stone: null },
  { name: '돌격대장', grade: '유물', level: 4, stone: 1 },
  { name: '아드레날린', grade: '유물', level: 3, stone: null },
  { name: '기습의 대가', grade: '영웅', level: 4, stone: null },
];
const DEMO_GEM_SKILLS = ['샘플 스킬 1', '샘플 스킬 2', '샘플 스킬 3', '샘플 스킬 4', '샘플 스킬 5', '샘플 스킬 6'];

/** 아이템 레벨이 높을수록 보석 · 포인트도 높게 — 원정대 순서대로 보면 차이가 보이게 */
function demoArmory(itemLevel = 0) {
  const top = itemLevel >= 1740 ? 10 : itemLevel >= 1700 ? 9 : itemLevel >= 1660 ? 8 : 7;
  const gems = Array.from({ length: 11 }, (_, i) => {
    const attack = i % 2 === 0; // 피해 · 재사용 대기시간을 번갈아
    const level = Math.max(5, top - Math.floor(i / 3));
    // 앞의 두 개는 광휘의 보석 — 종류가 이름에 없어도 효과로 "겁" · "작"이 붙는지 보이게
    const kind = i < 2 ? '광휘' : attack ? '겁화' : '작열';
    return {
      name: `${level}레벨 ${kind}의 보석`,
      level, kind, grade: level >= 9 ? '고대' : '유물', icon: null,
      skill: DEMO_GEM_SKILLS[Math.floor(i / 2) % DEMO_GEM_SKILLS.length],
      effect: attack ? `피해 ${(level * 4 + 4).toFixed(2)}% 증가` : `재사용 대기시간 ${(level * 2 + 4).toFixed(2)}% 감소`,
      option: level >= 9 ? `기본 공격력 ${(level * 0.1).toFixed(2)}% 증가` : '',
    };
  });
  const evolution = top >= 9 ? 120 : 100;
  return {
    image: null,
    arkPassive: {
      points: [
        { name: '진화', value: evolution, desc: top >= 9 ? '6랭크 25레벨' : '5랭크 20레벨' },
        { name: '깨달음', value: top * 10, desc: `${top - 4}랭크 ${top * 2}레벨` },
        { name: '도약', value: top * 7, desc: `${top - 5}랭크 ${top * 2}레벨` },
      ],
      nodes: [
        { kind: '진화', text: '1티어 치명 Lv.20' },
        { kind: '진화', text: '1티어 특화 Lv.10' },
        { kind: '진화', text: '2티어 무한한 마력 Lv.2' },
        { kind: '진화', text: '3티어 입식 타격가 Lv.2' },
        { kind: '진화', text: '4티어 음속 돌파 Lv.1' },
        { kind: '깨달음', text: '1티어 샘플 노드 Lv.3' },
        { kind: '깨달음', text: '2티어 샘플 노드 Lv.3' },
        { kind: '깨달음', text: '3티어 샘플 노드 Lv.1' },
        { kind: '도약', text: '1티어 초월적인 힘 Lv.5' },
        { kind: '도약', text: '2티어 충전된 힘 Lv.5' },
      ],
    },
    gems,
    engravings: DEMO_ENGRAVINGS,
    arkGrid: demoArkGrid(top),
  };
}

/** 아크그리드 샘플 — 자리 이름은 게임과 같고, 코어 이름 · 포인트 · 효과 레벨은 샘플 */
const DEMO_CORE_STEPS = [10, 14, 17, 18, 19, 20];
const DEMO_CORE_PLACES =['질서의 해', '질서의 달', '질서의 별', '혼돈의 해', '혼돈의 달', '혼돈의 별'];
function demoArkGrid(top) {
  return {
    cores: DEMO_CORE_PLACES.map((place, i) => {
      const grade = i < 2 && top >= 9 ? '고대' : '유물';
      return {
        place, name: `샘플 코어 ${i + 1}`, grade, icon: null,
        point: Math.max(10, top * 2 - i),
        gemsActive: i < 3 ? 4 : 3, gemsTotal: 4,
        // 포인트 구간별 효과 — 포인트가 모자란 구간이 회색으로 보이게 20P까지 둔다
        options: DEMO_CORE_STEPS.map((p, k) => ({ point: p, text: `샘플 효과 ${k + 1} — 피해 ${(p * 0.6).toFixed(1)}% 증가` })),
      };
    }),
    effects: [
      { name: '공격력', level: top * 3 },
      { name: '추가 피해', level: top * 2 },
      { name: '보스 피해', level: top * 2 + 1 },
    ],
  };
}

/** lib/data.js ARMORY_STORE와 같은 모양 — API를 부르지 않고 샘플을 돌려준다 */
export function createDemoArmoryStore(now = new Date()) {
  const entry = (name) => {
    const c = DEMO_ROSTER.find((x) => x.name === name);
    return { savedAt: now.getTime(), data: demoArmory(c?.itemLevel), demo: true };
  };
  return {
    async cached(name) { return entry(name); },
    isFresh: () => true,
    async load(name) { return entry(name); },
  };
}

/** 오늘 06:00 기준 몇 시간 뒤 → ISO 문자열 */
const at = (dayStart, hours) => new Date(dayStart.getTime() + hours * HOUR).toISOString();

/** 시작 시각 목록 (오늘 06:00부터 몇 시간 뒤인지) */
const ISLAND_HOURS = [3, 5, 7, 13, 15, 17];            // 09 · 11 · 13 · 19 · 21 · 23시
const HOURLY_FROM_11 = Array.from({ length: 18 }, (_, i) => 5 + i); // 11시 ~ 다음 날 04시, 매시 정각

/**
 * 오늘 날짜에 맞춘 샘플 일정 — lib/loa-api.js getCalendar()와 같은 모양
 * [{ type, name, times: [ISO] }]
 */
export function demoCalendar(now = new Date()) {
  const start = getLastDailyReset(now);
  return [
    { type: 'adventureIsland', name: '하모니 섬', times: ISLAND_HOURS.filter((_, i) => i % 2 === 0).map((h) => at(start, h)) },
    { type: 'adventureIsland', name: '메데이아', times: ISLAND_HOURS.map((h) => at(start, h)) },
    { type: 'adventureIsland', name: '볼라르 섬', times: ISLAND_HOURS.filter((_, i) => i % 2 === 1).map((h) => at(start, h)) },
    { type: 'fieldBoss', name: '필드보스', times: HOURLY_FROM_11.map((h) => at(start, h)) },
    // 카오스게이트는 실제 데이터와 같이 하루 매 정시 (lib/schedule.js withHourlyChaosGate)
    { type: 'chaosGate', name: CHAOS_GATE_NAME, times: hourlyStartsOfDay(now).map((d) => d.toISOString()) },
  ];
}

/* ───────── 거래소 시세 체험 (prd.md F11) ─────────
 * 이름은 실제 거래소 품목 이름이고, 가격 · 기록은 지어낸 샘플이다.
 * 추가 · 삭제 · 목표가는 해 볼 수 있지만 저장하지 않고 알림도 보내지 않는다.
 */
const DEMO_CATEGORIES = Object.freeze([
  { code: 50000, name: '강화 재료' },
  { code: 40000, name: '각인서' },
  { code: 60000, name: '배틀 아이템' },
  { code: 90000, name: '생활' },
]);

// base = 오늘 최저가 근처, trend = 14일 동안 오르내린 정도 (+면 오름)
const DEMO_MARKET_ITEMS = Object.freeze([
  { id: 9001, name: '운명의 파괴석', grade: '고급', bundleCount: 100, categoryCode: 50000, base: 112, trend: -0.12 },
  { id: 9002, name: '운명의 수호석', grade: '고급', bundleCount: 100, categoryCode: 50000, base: 31, trend: 0.08 },
  { id: 9003, name: '운명의 돌파석', grade: '희귀', bundleCount: 1, categoryCode: 50000, base: 96, trend: 0.15 },
  { id: 9004, name: '아비도스 융화 재료', grade: '희귀', bundleCount: 1, categoryCode: 50000, base: 84, trend: -0.05 },
  { id: 9005, name: '원한 각인서', grade: '유물', bundleCount: 1, categoryCode: 40000, base: 2150, trend: 0.2 },
  { id: 9006, name: '아드레날린 각인서', grade: '유물', bundleCount: 1, categoryCode: 40000, base: 1680, trend: -0.18 },
  { id: 9007, name: '정령의 회복약', grade: '영웅', bundleCount: 1, categoryCode: 60000, base: 24, trend: 0.03 },
  { id: 9008, name: '목재', grade: '일반', bundleCount: 100, categoryCode: 90000, base: 72, trend: -0.07 },
]);

/** 처음 관심 품목 — 파괴석은 목표가에 닿은 상태라 금색 표시가 바로 보인다 */
const DEMO_START_WATCH = [
  { id: 9001, target: { price: 115, dir: 'below' } },
  { id: 9003, target: null },
  { id: 9004, target: null },
  { id: 9005, target: { price: 2500, dir: 'above' } },
];

const STAT_DAYS = 14;
const round1 = (n) => Math.round(n * 10) / 10;

/** 품목마다 늘 같은 모양으로 오르내리는 14일 기록 (오늘이 마지막) */
function demoQuote(item, now) {
  const stats = Array.from({ length: STAT_DAYS }, (_, i) => {
    const daysAgo = STAT_DAYS - 1 - i;
    const wave = Math.sin(i * 0.9 + item.id) * 0.04;
    const drift = -item.trend * (daysAgo / (STAT_DAYS - 1));
    const date = kstDateKey(new Date(now.getTime() - daysAgo * 24 * HOUR));
    return { date, avgPrice: round1(item.base * (1 + drift + wave)) };
  });
  return {
    currentMinPrice: Math.round(item.base),
    yDayAvgPrice: stats[STAT_DAYS - 2].avgPrice,
    recentPrice: Math.round(item.base),
    stats,
    statsDay: kstDateKey(now),
  };
}

const toFound = (item) => ({
  id: item.id, name: item.name, grade: item.grade, bundleCount: item.bundleCount, categoryCode: item.categoryCode,
  categoryName: DEMO_CATEGORIES.find((c) => c.code === item.categoryCode)?.name || '',
  currentMinPrice: Math.round(item.base), yDayAvgPrice: null,
});

/** lib/market.js MARKET_STORE와 같은 모양의, 저장하지 않는 체험 저장소 */
export function createDemoMarketStore(now = new Date()) {
  const byId = new Map(DEMO_MARKET_ITEMS.map((it) => [it.id, it]));
  const quotes = Object.fromEntries(DEMO_MARKET_ITEMS.map((it) => [it.id, demoQuote(it, now)]));
  let list = DEMO_START_WATCH.map(({ id, target }) => ({ ...toFound(byId.get(id)), target, notifiedFor: null }));
  const cache = () => ({ savedAt: now.getTime(), data: quotes, demo: true });
  return {
    demo: true,
    async list() { return structuredClone(list); },
    async add(found) {
      if (!list.some((w) => w.id === found.id) && list.length < 10) list = [...list, { ...found, target: null, notifiedFor: null }];
      return structuredClone(list);
    },
    async remove(id) { list = list.filter((w) => w.id !== id); return structuredClone(list); },
    async setTarget(id, target) { list = list.map((w) => (w.id === id ? { ...w, target } : w)); return structuredClone(list); },
    async cached() { return cache(); },
    async refresh() { return cache(); },
    // 상세 모달의 품목 새로고침 — 샘플 시세 그대로
    async refreshItem(item) { return structuredClone(quotes[item.id] ?? null); },
    // 실제 검색과 같이 전체 분류면 모든 분류에서, 띄어쓰기는 무시하고 찾는다
    async search({ name, categoryCode }) {
      const key = squashName(name);
      const hits = DEMO_MARKET_ITEMS
        .filter((it) => (!categoryCode || it.categoryCode === Number(categoryCode)) && (!key || squashName(it.name).includes(key)));
      return sortHits(hits, key).map(toFound);
    },
    async categories() { return DEMO_CATEGORIES; },
    // 상세 모달에서 등록하지 않은 품목 미리 보기 — 샘플 시세 그대로
    async preview(found) { return structuredClone(quotes[found.id] ?? null); },
  };
}

/* ───────── 경매장 검색 체험 (prd.md F17) ───────── */
const DEMO_AUCTION_OPTIONS = {
  categories: [
    { code: 210000, name: '보석', subs: [] },
    { code: 200000, name: '장신구', subs: [{ code: 200010, name: '목걸이' }, { code: 200020, name: '귀걸이' }, { code: 200030, name: '반지' }] },
  ],
  grades: ['고대', '유물', '전설', '영웅'],
  tiers: [3, 4],
  qualities: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
  classes: ['바드', '버서커', '소서리스', '블레이드', '기상술사'],
  etc: [{
    value: 7, text: '연마 효과', tiers: [4],
    subs: [
      { value: 41, text: '추가 피해', values: [{ value: 60, display: '0.60%' }, { value: 160, display: '1.60%' }, { value: 260, display: '2.60%' }] },
      { value: 45, text: '공격력 %', values: [{ value: 40, display: '0.40%' }, { value: 95, display: '0.95%' }, { value: 155, display: '1.55%' }] },
      { value: 49, text: '치명타 적중률', values: [{ value: 40, display: '0.40%' }, { value: 95, display: '0.95%' }, { value: 155, display: '1.55%' }] },
    ],
  }],
};
const DEMO_AUCTION_SKILLS = { 바드: '천상의 연주', 버서커: '레드 더스트', 소서리스: '블레이즈', 블레이드: '블리츠 러시', 기상술사: '풍뢰일광' };

/** 샘플 매물 — 보석 · 장신구를 섞어 30개. 가격 · 남은 시간은 순서로 정해 늘 같게 */
function demoAuctionItems(now) {
  const items = [];
  const classes = DEMO_AUCTION_OPTIONS.classes;
  const gems = [['10레벨 겁화의 보석', 'GEM_SKILL_DAMAGE', '피해', 44, 1_450_000], ['9레벨 겁화의 보석', 'GEM_SKILL_DAMAGE', '피해', 40, 520_000],
    ['10레벨 작열의 보석', 'GEM_SKILL_COOLDOWN_REDUCTION', '재사용 대기시간 감소', 24, 980_000], ['8레벨 작열의 보석', 'GEM_SKILL_COOLDOWN_REDUCTION', '재사용 대기시간 감소', 20, 120_000]];
  gems.forEach(([name, type, effect, value, base], g) => classes.forEach((cls, c) => {
    const k = g * 5 + c;
    items.push({
      cat: 210000, name, grade: g === 3 ? '유물' : '고대', tier: 4, level: null, icon: '', quality: null,
      buyPrice: k % 7 === 3 ? null : Math.round(base * (0.92 + ((k * 37) % 23) / 100)),
      bidPrice: Math.round(base * 0.8), startPrice: Math.round(base * 0.8), bidCount: k % 3, tradeAllow: null, upgrade: null,
      endsAt: now.getTime() + ((k * 53) % 70 + 2) * 60 * 60 * 1000,
      options: [{ type, name: DEMO_AUCTION_SKILLS[cls], tripod: '', value, percent: true, penalty: false, className: cls }],
    });
  }));
  const acc = [['고대 목걸이', 200010], ['고대 귀걸이', 200020], ['고대 반지', 200030]];
  const pol = DEMO_AUCTION_OPTIONS.etc[0].subs;
  for (let k = 0; k < 10; k += 1) {
    const [name, cat] = acc[k % 3];
    const s = pol[k % 3];
    const v = s.values[Math.floor(k / 3) % 3];
    items.push({
      cat, name, grade: '고대', tier: 4, level: null, icon: '', quality: 60 + ((k * 13) % 41),
      buyPrice: 80_000 + ((k * 7919) % 400_000), bidPrice: 60_000, startPrice: 60_000, bidCount: 0, tradeAllow: 2, upgrade: null,
      endsAt: now.getTime() + ((k * 29) % 60 + 1) * 60 * 60 * 1000,
      options: [{ type: 'ACCESSORY_UPGRADE', name: s.text, tripod: '', value: v.value / 100, percent: true, penalty: false, className: '', polishSub: s.value, polishValue: v.value }],
    });
  }
  return items;
}

/** lib/auction.js AUCTION_STORE와 같은 모양의, 저장하지 않는 체험 저장소 */
export function createDemoAuctionStore(now = new Date()) {
  const all = demoAuctionItems(now);
  const parentOf = new Map(DEMO_AUCTION_OPTIONS.categories.flatMap((c) => [[c.code, c.code], ...c.subs.map((x) => [x.code, c.code])]));
  const matches = (it, q) => {
    if (q.categoryCode && it.cat !== q.categoryCode && parentOf.get(it.cat) !== q.categoryCode) return false;
    if (q.itemName && !squashName(it.name).includes(squashName(q.itemName))) return false;
    if (q.grade && it.grade !== q.grade) return false;
    if (q.tier && it.tier !== q.tier) return false;
    if (q.quality != null && (it.quality ?? -1) < q.quality) return false;
    if (q.className && !it.options.some((o) => o.className === q.className)) return false;
    return (q.etc || []).every((e) => it.options.some((o) => (e.second == null || o.polishSub === e.second)
      && o.polishSub != null && (e.min == null || o.polishValue >= e.min) && (e.max == null || o.polishValue <= e.max)));
  };
  const sorters = {
    BUY_PRICE: (a, b) => (a.buyPrice ?? Infinity) - (b.buyPrice ?? Infinity),
    EXPIREDATE: (a, b) => a.endsAt - b.endsAt,
    ITEM_QUALITY: (a, b) => (b.quality ?? -1) - (a.quality ?? -1),
    ITEM_GRADE: (a, b) => (a.grade === b.grade ? 0 : a.grade === '고대' ? -1 : 1),
  };
  const find = (q) => all.filter((it) => matches(it, q)).sort(sorters[q.sort] || sorters.BUY_PRICE);
  const lowestOf = (q) => {
    const hits = find({ ...q, sort: 'BUY_PRICE' });
    const prices = hits.map((it) => it.buyPrice).filter(Boolean);
    return { lowest: prices.length ? Math.min(...prices) : null, total: hits.length };
  };
  let list = [];
  let n = 0;
  const cache = () => ({ savedAt: now.getTime(), data: Object.fromEntries(list.map((w) => [w.id, lowestOf(w.query)])), demo: true });
  // 처음 보여 줄 관심 조건 두 개 — 하나는 목표가에 닿은 상태
  const start = [
    { label: '보석 · 10레벨 겁화의 보석 · 바드', query: { categoryCode: 210000, itemName: '10레벨 겁화의 보석', className: '바드' }, target: { price: 1_600_000 } },
    { label: '장신구 · 고대 · 추가 피해 1.60%~', query: { categoryCode: 200000, grade: '고대', etc: [{ first: 7, second: 41, min: 160, max: null }] }, target: null },
  ];
  list = start.map((s) => ({ id: `demo-${(n += 1)}`, ...s, notifiedFor: null }));
  return {
    demo: true,
    async list() { return structuredClone(list); },
    async add({ query, label, target = null }) {
      const key = JSON.stringify(query);
      const same = list.find((w) => JSON.stringify(w.query) === key);
      if (same) return same.id;
      if (list.length >= 10) throw new Error('관심 조건은 10개까지예요.');
      const id = `demo-${(n += 1)}`;
      list = [...list, { id, label, query, target, notifiedFor: null }];
      return id;
    },
    async remove(id) { list = list.filter((w) => w.id !== id); },
    async setTarget(id, target) { list = list.map((w) => (w.id === id ? { ...w, target } : w)); },
    async cached() { return cache(); },
    async refresh() { return cache(); },
    async options() { return structuredClone(DEMO_AUCTION_OPTIONS); },
    async search(q, pageNo = 1) {
      const hits = find(q);
      return { total: hits.length, pageNo, items: structuredClone(hits.slice((pageNo - 1) * 10, pageNo * 10)) };
    },
  };
}
