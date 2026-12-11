// 로스트아크 오픈 API 호출. 화면 코드는 fetch 대신 이 파일의 함수만 쓴다.
// 응답은 화면에 필요한 필드만 골라 정리된 객체로 돌려준다.

import { getApiKey } from './storage.js';
import { parseKst } from './time.js';

const BASE_URL = 'https://developer-lostark.game.onstove.com';

/** 오류 종류별로 화면에서 다른 안내를 보여 주기 위한 오류 */
export class LoaApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const ERROR_MESSAGES = Object.freeze({
  NO_KEY: 'API 키가 없어요. 설정에서 입력해 주세요.',
  NO_CHARACTER: '대표 캐릭터를 설정에서 입력해 주세요.',
  UNAUTHORIZED: 'API 키가 올바르지 않아요. 설정에서 다시 확인해 주세요.',
  NOT_FOUND: '캐릭터를 찾지 못했어요. 이름을 확인해 주세요.',
  RATE_LIMIT: '호출 제한(1분 100회)에 걸렸어요. 잠시 후 다시 시도해 주세요.',
  MAINTENANCE: '로스트아크 서버 점검 중이에요.',
  NETWORK: '네트워크 오류가 났어요. 인터넷 연결을 확인해 주세요.',
  HTTP: '데이터를 받아오지 못했어요.',
});

export function errorMessage(error) {
  return ERROR_MESSAGES[error?.code] || ERROR_MESSAGES.HTTP;
}

/** "1,640.00" 같은 문자열 → 1640 */
export function toNumber(value) {
  if (typeof value === 'number') return value;
  const n = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** body를 주면 JSON POST로 보낸다 (거래소 검색은 POST, prd.md 5.1) */
async function request(path, apiKey, body) {
  const key = apiKey ?? (await getApiKey());
  if (!key) throw new LoaApiError('NO_KEY', ERROR_MESSAGES.NO_KEY);

  const headers = { accept: 'application/json', authorization: `bearer ${key}` };
  const init = body === undefined
    ? { headers }
    : { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) };

  let res;
  try {
    res = await fetch(BASE_URL + path, init);
  } catch {
    throw new LoaApiError('NETWORK', ERROR_MESSAGES.NETWORK);
  }

  if (res.status === 401 || res.status === 403) throw new LoaApiError('UNAUTHORIZED', ERROR_MESSAGES.UNAUTHORIZED);
  if (res.status === 429) throw new LoaApiError('RATE_LIMIT', ERROR_MESSAGES.RATE_LIMIT);
  if (res.status === 503) throw new LoaApiError('MAINTENANCE', ERROR_MESSAGES.MAINTENANCE);
  if (!res.ok) {
    // 400은 요청 조건 문제라 서버가 준 이유를 함께 보여 준다 (경매장 검색 조건 등 — 키 · 헤더는 담기지 않음)
    const reason = res.status === 400 ? await res.text().then(serverReason).catch(() => '') : '';
    throw new LoaApiError('HTTP', `${ERROR_MESSAGES.HTTP} (HTTP ${res.status}${reason ? ` · ${reason}` : ''})`);
  }

  // 캐릭터가 없으면 200과 함께 null이 오므로 빈 본문도 처리한다
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/** 400 응답 본문에서 사람이 읽을 이유만 (JSON이면 Message 류, 아니면 글자 앞부분) */
function serverReason(text) {
  let msg = text;
  try {
    const j = JSON.parse(text);
    msg = j?.Message || j?.message || j?.title || Object.values(j?.errors || {}).flat()[0] || '';
  } catch { /* 글자 그대로 */ }
  return stripTags(msg).slice(0, 120);
}

const encode = (name) => encodeURIComponent(String(name).trim());

/** 원정대 캐릭터 목록 (모든 서버) */
export async function getSiblings(characterName, apiKey) {
  const list = await request(`/characters/${encode(characterName)}/siblings`, apiKey);
  if (!Array.isArray(list) || list.length === 0) throw new LoaApiError('NOT_FOUND', ERROR_MESSAGES.NOT_FOUND);
  return list.map((c) => ({
    name: c.CharacterName,
    server: c.ServerName,
    className: c.CharacterClassName,
    itemLevel: toNumber(c.ItemAvgLevel),
  }));
}

/** 캐릭터 기본 정보: 직업 · 아이템 레벨 · 전투력 */
export async function getProfile(characterName, apiKey) {
  const p = await request(`/armories/characters/${encode(characterName)}/profiles`, apiKey);
  if (!p) throw new LoaApiError('NOT_FOUND', ERROR_MESSAGES.NOT_FOUND);
  return {
    name: p.CharacterName,
    server: p.ServerName,
    className: p.CharacterClassName,
    itemLevel: toNumber(p.ItemAvgLevel),
    // 전투력 필드 이름은 실제 응답으로 확인 필요 — 없으면 null로 두고 화면에서 "-" 표시
    combatPower: toNumber(p.CombatPower),
  };
}

/* ───────── 전투정보실 (캐릭터 상세 모달, prd.md F3) ─────────
 * 응답 모양은 공식 Swagger(/swagger-doc/endpoints/armories)로 확인 (2026-12-06):
 * { ArmoryProfile: { CharacterImage, ... }, ArmoryEngraving: { ArkPassiveEffects: [{ Name, Grade, Level, AbilityStoneLevel }] },
 *   ArmoryGem: { Gems: [{ Slot, Name, Icon, Level, Grade }], Effects: { Skills: [{ GemSlot, Name, Description: [] }] } },
 *   ArkPassive: { Points: [{ Name, Value, Description }], Effects: [{ Name, Description, Icon }] },
 *   ArkGrid: { Slots: [{ Index, Icon, Name, Point, Grade, Gems: [{ Index, IsActive, Grade }] }], Effects: [{ Name, Level }] } }
 * 보석 이름 · 아크패시브 설명에는 <FONT> 같은 태그가 섞여 와서 글자만 뽑는다 (화면은 textContent로만 넣음).
 */
const ARMORY_FILTERS = 'profiles+engravings+gems+arkpassive+arkgrid';

/** "<FONT COLOR='#F99200'>10레벨 겁화의 보석</FONT>" → "10레벨 겁화의 보석" */
export const stripTags = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** 모달 왼쪽에 쓰는 것만: 캐릭터 모습 · 아크패시브 · 보석 · 각인 · 아크그리드 */
export async function getArmory(characterName, apiKey) {
  // filters는 "+"로 잇는 것이 API 규칙이라 그대로 붙인다 (encodeURIComponent하면 %2B가 됨)
  const a = await request(`/armories/characters/${encode(characterName)}?filters=${ARMORY_FILTERS}`, apiKey);
  if (!a) throw new LoaApiError('NOT_FOUND', ERROR_MESSAGES.NOT_FOUND);
  return {
    image: a.ArmoryProfile?.CharacterImage || null,
    arkPassive: toArkPassive(a.ArkPassive),
    gems: toGems(a.ArmoryGem),
    engravings: toEngravings(a.ArmoryEngraving),
    arkGrid: toArkGrid(a.ArkGrid),
  };
}

/**
 * 코어 Tooltip(아이템 툴팁과 같은 JSON 문자열, 값에 HTML이 섞임)에서 "[10P] 효과" 구간을 뽑는다.
 * 툴팁 구조는 문서에 없어 모양에 기대지 않고, 모든 글자 값을 줄 단위로 훑어 [nP]로 시작하는 줄을 찾는다.
 * 한 구간의 효과가 여러 줄이면 다음 [nP]가 나올 때까지 이어 붙인다.
 */
export function coreOptions(tooltip) {
  const texts = [];
  const walk = (v) => {
    if (typeof v === 'string') texts.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  try { walk(JSON.parse(tooltip)); } catch { if (tooltip) texts.push(String(tooltip)); }

  const options = [];
  for (const text of texts) {
    if (!/\[\s*\d+\s*P\s*\]/i.test(stripTags(text))) continue;
    // <BR>은 줄바꿈으로 살린 뒤 태그를 뗀다
    const lines = String(text).replace(/<br\s*\/?>/gi, '\n').split('\n').map(stripTags).filter(Boolean);
    let open = null;
    for (const line of lines) {
      const m = line.match(/^\[\s*(\d+)\s*P\s*\]\s*(.*)$/i);
      if (m) {
        open = { point: Number(m[1]), text: m[2] };
        options.push(open);
      } else if (open) {
        open.text = `${open.text} ${line}`.trim();
      }
    }
  }
  // 같은 구간이 두 번 잡히면(요약 · 상세) 처음 것만, 포인트 순으로
  const seen = new Set();
  return options.filter((o) => o.text && !seen.has(o.point) && seen.add(o.point)).sort((a, b) => a.point - b.point);
}

/** 아크그리드 코어 6칸 + 효과. 코어 Name은 "질서의 해 코어 : 코어 이름" 모양이라 자리와 이름으로 나눈다 */
function toArkGrid(g) {
  return {
    cores: (g?.Slots || [])
      .slice()
      .sort((a, b) => (a.Index ?? 0) - (b.Index ?? 0))
      .map((slot) => {
        const full = stripTags(slot.Name);
        const [place, name] = full.includes(':') ? full.split(':').map((t) => t.trim()) : ['', full];
        const gems = slot.Gems || [];
        return {
          place: place.replace(/\s*코어$/, ''), // "질서의 해"
          name: name || full,
          grade: slot.Grade || '',
          point: slot.Point ?? null,
          icon: slot.Icon || null,
          gemsActive: gems.filter((x) => x.IsActive).length,
          gemsTotal: gems.length,
          options: coreOptions(slot.Tooltip), // [{ point: 10, text }] — 포인트 구간별 코어 효과
        };
      }),
    effects: (g?.Effects || []).map((e) => ({ name: stripTags(e.Name), level: e.Level ?? null })),
  };
}

function toArkPassive(ap) {
  return {
    points: (ap?.Points || []).map((p) => ({ name: p.Name, value: p.Value ?? 0, desc: stripTags(p.Description) })),
    // Name = 진화 · 깨달음 · 도약, Description = "진화 1티어 특화 Lv.30" → 앞의 종류 이름은 떼고 저장
    nodes: (ap?.Effects || []).map((e) => {
      const text = stripTags(e.Description);
      return { kind: e.Name, text: e.Name && text.startsWith(e.Name) ? text.slice(e.Name.length).trim() : text };
    }),
  };
}

function toGems(g) {
  const skills = new Map((g?.Effects?.Skills || []).map((s) => [s.GemSlot, s]));
  return (g?.Gems || [])
    .map((gem) => {
      const name = stripTags(gem.Name);
      const skill = skills.get(gem.Slot);
      return {
        name, // 보석 말풍선 제목 (예: "10레벨 광휘의 보석")
        level: gem.Level ?? toNumber(name.match(/(\d+)레벨/)?.[1]),
        kind: name.match(/(\S+)의 보석/)?.[1] || name, // 겁화 · 작열 · 멸화 · 홍염 · 광휘 …
        grade: gem.Grade || '',
        icon: gem.Icon || null,
        skill: skill?.Name || '',
        effect: stripTags([].concat(skill?.Description || []).join(' ')),
        option: stripTags(skill?.Option), // 추가 효과 (예: 기본 공격력 증가) — 없으면 ''
      };
    })
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
}

function toEngravings(e) {
  // 아크패시브 이후 각인은 ArkPassiveEffects (등급 · 레벨 · 스톤 레벨)
  const list = e?.ArkPassiveEffects || [];
  if (list.length) {
    return list.map((x) => ({ name: x.Name, grade: x.Grade || '', level: x.Level ?? null, stone: x.AbilityStoneLevel ?? null }));
  }
  // 예전 형식: Effects의 Name이 "원한 Lv. 3"
  return (e?.Effects || []).map((x) => {
    const m = stripTags(x.Name).match(/^(.*?)\s*Lv\.\s*(\d+)/);
    return { name: m ? m[1] : stripTags(x.Name), grade: '', level: m ? Number(m[2]) : null, stone: null };
  });
}

/** 캘린더 CategoryName → 알림 종류 키 (lib/storage.js EVENT_TYPES) */
function eventTypeOf(categoryName) {
  const c = String(categoryName || '').replace(/\s/g, '');
  if (c.includes('모험섬')) return 'adventureIsland';
  if (c.includes('필드보스')) return 'fieldBoss';
  if (c.includes('카오스게이트')) return 'chaosGate';
  return null;
}

/**
 * 게임 콘텐츠 일정 중 모험섬·필드보스·카오스게이트만 골라
 * [{ type, name, times: [ISO 문자열] }] 형태로 돌려준다.
 */
export async function getCalendar(apiKey) {
  const list = (await request('/gamecontents/calendar', apiKey)) || [];
  const out = [];
  for (const item of list) {
    const type = eventTypeOf(item.CategoryName);
    if (!type) continue;
    const times = (item.StartTimes || [])
      .map(parseKst)
      .filter(Boolean)
      .map((d) => d.toISOString());
    if (times.length) out.push({ type, name: item.ContentsName, times });
  }
  return out;
}

/* ───────── 거래소 (prd.md F11) ─────────
 * 응답 모양은 공식 Swagger(/swagger-doc/endpoints/markets)로 확인 (2026-12-06):
 * - GET /markets/options → { Categories: [{ Code, CodeName, Subs }], ItemGrades, ItemTiers, Classes }
 * - POST /markets/items → { PageNo, PageSize, TotalCount, Items: [{ Id, Name, Grade, Icon, BundleCount,
 *   TradeRemainCount, YDayAvgPrice, RecentPrice, CurrentMinPrice }] }
 * - GET /markets/items/{id} → [{ Name, BundleCount, TradeRemainCount, ToolTip, Stats: [{ Date, AvgPrice, TradeCount }] }]
 * 현재 최저가는 검색 응답에만 있고, 날짜별 평균가는 품목 조회에만 있어서 둘을 같이 쓴다.
 */

/** 거래소 큰 분류 [{ code, name }] — 품목 검색의 분류 고르기용 */
export async function getMarketCategories(apiKey) {
  const options = await request('/markets/options', apiKey);
  return (options?.Categories || []).map((c) => ({ code: c.Code, name: c.CodeName }));
}

const toMarketItem = (it, categoryCode) => ({
  id: it.Id,
  name: it.Name,
  grade: it.Grade || '',
  icon: it.Icon || '',
  bundleCount: it.BundleCount || 1,
  categoryCode,
  currentMinPrice: toNumber(it.CurrentMinPrice),
  yDayAvgPrice: toNumber(it.YDayAvgPrice),
  recentPrice: toNumber(it.RecentPrice),
});

/** 이름으로 거래소 품목 검색 — 한 페이지에 최대 10개 (MARKET_PAGE_SIZE) */
export const MARKET_PAGE_SIZE = 10;
export async function searchMarketItems({ name, categoryCode, pageNo = 1 }, apiKey) {
  const body = { Sort: 'GRADE', SortCondition: 'ASC', ItemName: String(name || '').trim(), PageNo: pageNo };
  if (categoryCode) body.CategoryCode = Number(categoryCode);
  const res = await request('/markets/items', apiKey, body);
  return (res?.Items || []).map((it) => toMarketItem(it, body.CategoryCode ?? null));
}

/** 품목의 날짜별 평균가 [{ date: 'YYYY-MM-DD', avgPrice }] — 오래된 날부터 */
export async function getMarketStats(itemId, apiKey) {
  const list = (await request(`/markets/items/${encodeURIComponent(itemId)}`, apiKey)) || [];
  // 각인서는 거래 가능 횟수(TradeRemainCount)별로 묶음이 2개 온다 — 맨 앞 TradeRemainCount 1 묶음은 14일 모두
  // AvgPrice 0 · TradeCount 0이고, 실제 시세는 뒤의 TradeRemainCount 0 묶음에 있다 (실제 응답으로 확인, 2026-12-07).
  // 그래서 0(그날 거래 없음)은 버리고, 값이 있는 날이 가장 많은 묶음을 쓴다
  const cleaned = list.map((e) => (e?.Stats || [])
    .map((s) => ({ date: String(s.Date).slice(0, 10), avgPrice: toNumber(s.AvgPrice) }))
    .filter((s) => s.avgPrice != null && s.avgPrice > 0)
    .sort((a, b) => a.date.localeCompare(b.date)));
  return cleaned.reduce((best, stats) => (stats.length > best.length ? stats : best), []);
}

/* ───────── 경매장 (prd.md F17) ─────────
 * 모양은 공식 Swagger(/swagger-doc/endpoints/auctions)로 확인 (2026-12-11). 지금 매물만 주고 날짜별 기록은 없다.
 */
export const AUCTION_PAGE_SIZE = 10;

/** 검색 조건 코드: 분류 · 등급 · 티어 · 품질 · 직업 · 상세 옵션(EtcOptions) */
export async function getAuctionOptions(apiKey) {
  const o = (await request('/auctions/options', apiKey)) || {};
  return {
    categories: (o.Categories || []).map((c) => ({
      code: c.Code, name: c.CodeName,
      subs: (c.Subs || []).map((x) => ({ code: x.Code, name: x.CodeName })),
    })),
    grades: (o.ItemGrades || []).filter(Boolean),
    tiers: (o.ItemTiers || []).filter((t) => Number.isFinite(t)),
    qualities: (o.ItemGradeQualities || []).filter((q) => Number.isFinite(q)),
    classes: (o.Classes || []).filter(Boolean),
    etc: (o.EtcOptions || []).map((e) => ({
      value: e.Value, text: stripTags(e.Text), tiers: e.Tiers || [],
      subs: (e.EtcSubs || []).map((x) => ({
        value: x.Value, text: stripTags(x.Text), tiers: x.Tiers || [], categories: x.Categorys || [],
        values: (x.EtcValues || []).map((v) => ({ value: v.Value, display: stripTags(v.DisplayValue), percent: Boolean(v.IsPercentage) })),
      })),
    })),
  };
}

/**
 * 저장하는 검색 조건(lib/auction.js) → 요청 본문.
 * q = { categoryCode, itemName, grade, tier, quality, className, etc: [{ first, second, min, max }], sort, sortCondition }
 */
export function toAuctionBody(q, pageNo = 1) {
  // 경매장은 분류(CategoryCode)가 꼭 있어야 하고, 빈 필드도 공식 예시처럼 모두 채워 보낸다 (빠지면 HTTP 400, 2026-12-11)
  const num = (v) => (v == null || v === '' ? null : Number(v));
  const body = {
    ItemLevelMin: 0,
    ItemLevelMax: 0,
    ItemGradeQuality: num(q.quality),
    ItemUpgradeLevel: null,
    ItemTradeAllowCount: null,
    SkillOptions: [],
    EtcOptions: [],
    Sort: q.sort || 'BUY_PRICE',
    CategoryCode: Number(q.categoryCode) || 0,
    CharacterClass: q.className || '',
    ItemTier: num(q.tier),
    ItemGrade: q.grade || '',
    ItemName: q.itemName?.trim() || '',
    PageNo: pageNo,
    SortCondition: q.sortCondition || (q.sort && q.sort !== 'BUY_PRICE' && q.sort !== 'EXPIREDATE' ? 'DESC' : 'ASC'),
  };
  const etc = (q.etc || []).filter((e) => e.first != null && e.first !== '');
  if (etc.length) {
    body.EtcOptions = etc.map((e) => ({
      FirstOption: Number(e.first),
      SecondOption: e.second == null || e.second === '' ? null : Number(e.second),
      MinValue: e.min == null || e.min === '' ? null : Number(e.min),
      MaxValue: e.max == null || e.max === '' ? null : Number(e.max),
    }));
  }
  return body;
}

const toAuctionItem = (it) => {
  const info = it.AuctionInfo || {};
  const end = parseKst(info.EndDate);
  return {
    name: stripTags(it.Name),
    grade: it.Grade || '',
    tier: it.Tier ?? null,
    level: it.Level ?? null,
    icon: it.Icon || '',
    quality: it.GradeQuality ?? null,
    // 즉시 구매가가 없는 매물은 0이나 null로 온다 — 화면에서는 "입찰만"
    buyPrice: toNumber(info.BuyPrice) || null,
    bidPrice: toNumber(info.BidPrice) || toNumber(info.BidStartPrice) || null,
    startPrice: toNumber(info.StartPrice) || null,
    bidCount: info.BidCount ?? 0,
    endsAt: end ? end.getTime() : null,
    tradeAllow: info.TradeAllowCount ?? null,
    upgrade: info.UpgradeLevel ?? null,
    options: (it.Options || []).map((o) => ({
      type: o.Type || '',
      name: stripTags(o.OptionName),
      tripod: stripTags(o.OptionNameTripod),
      value: o.Value ?? null,
      percent: Boolean(o.IsValuePercentage),
      penalty: Boolean(o.IsPenalty),
      className: o.ClassName || '',
    })),
  };
};

/** 조건에 맞는 지금 매물 한 페이지(10개) — { total, pageNo, items } */
export async function searchAuctionItems(q, pageNo = 1, apiKey) {
  const res = await request('/auctions/items', apiKey, toAuctionBody(q, pageNo));
  return {
    total: res?.TotalCount ?? 0,
    pageNo: res?.PageNo ?? pageNo,
    items: (res?.Items || []).map(toAuctionItem),
  };
}

/** 대표 캐릭터 기준 원정대(같은 서버) 캐릭터 정보를 아이템 레벨 순으로 */
export async function getRoster(mainCharacter, apiKey) {
  const key = apiKey ?? (await getApiKey());
  const siblings = await getSiblings(mainCharacter, key);
  const main = siblings.find((c) => c.name === String(mainCharacter).trim());
  // 로스트아크의 원정대는 서버 단위라 대표 캐릭터와 같은 서버만 남긴다
  const members = main ? siblings.filter((c) => c.server === main.server) : siblings;

  // 1분 100회 제한을 넘지 않도록 3개씩 나눠서 요청한다
  const result = [];
  for (let i = 0; i < members.length; i += 3) {
    const chunk = members.slice(i, i + 3);
    const profiles = await Promise.all(
      chunk.map((c) => getProfile(c.name, key).catch(() => ({ ...c, combatPower: null }))),
    );
    result.push(...profiles);
  }
  return result.sort((a, b) => (b.itemLevel ?? 0) - (a.itemLevel ?? 0));
}
