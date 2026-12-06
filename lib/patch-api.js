// 로아 밸패 사이트(Google Apps Script 웹 앱)에서 최신 밸런스 패치 요약을 받는다.
// 읽기 전용 ?view=json만 호출한다. 원본 응답에는 직업 아이콘 이미지가 들어 있어 무거우므로
// 필요한 숫자만 뽑아 작게 줄인 뒤 저장한다. 직업 아이콘(jobIcons)은 원정대 목록에서 쓰므로 따로 골라 낸다.

export const PATCH_SITE_URL =
  'https://script.google.com/macros/s/AKfycbyPTystGY5NtJ3zf8iiDHmhRYHW5jdBD6gO-7SfiSuFvVt9eqp8BUP4PX63by6_b5Xf/exec';

export class PatchApiError extends Error {}

/** 변경 항목 하나를 상향/하향/조정으로 분류 (diffs[].good: 사용자에게 좋은 변화인지) */
function directionOf(item) {
  const diffs = Array.isArray(item.diffs) ? item.diffs : [];
  if (!diffs.length) return 'other';
  const good = diffs.filter((d) => d.good).length;
  if (good === diffs.length) return 'up';
  if (good === 0) return 'down';
  return 'mixed';
}

/**
 * 밸패 사이트 한 번 받기
 * { latest: 최신 패치 요약 | null, jobIcons: { 직업 이름: 'data:image/...' } }
 */
export async function getPatchSite() {
  let res;
  try {
    res = await fetch(`${PATCH_SITE_URL}?view=json`);
  } catch {
    throw new PatchApiError('밸패 사이트에 연결하지 못했어요.');
  }
  if (!res.ok) throw new PatchApiError(`밸패 정보를 받지 못했어요. (HTTP ${res.status})`);

  let data;
  try {
    data = await res.json();
  } catch {
    // 웹 앱 액세스가 "모든 사용자"가 아니면 JSON 대신 로그인 페이지(HTML)가 온다
    throw new PatchApiError('밸패 사이트 응답을 읽지 못했어요. 웹 앱 액세스 권한을 확인해 주세요.');
  }

  return {
    latest: summarizeLatest(data),
    jobIcons: pickJobIcons(data.jobIcons, data.jobIconsHD),
    jobDetails: pickJobDetails(data),
  };
}

const DATA_IMAGE = /^data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+$/;
// 사이트의 고해상도 직업 아이콘은 퍼센트 인코딩된 SVG(흰색 도형) — 따옴표 · 꺾쇠 · 줄바꿈이 없는 것만
// (CSS url("…")에 넣으므로 따옴표가 섞이면 안 되고, mask 그림이라 SVG 안 스크립트는 실행되지 않는다)
const DATA_SVG = /^data:image\/svg\+xml,[^"'\\<>\r\n]+$/;

/** 화면에 그림으로 넣어도 되는 직업 아이콘인지 (base64 그림 또는 인코딩된 SVG) */
export function isIconSrc(src) {
  return typeof src === 'string' && (DATA_IMAGE.test(src) || DATA_SVG.test(src));
}
const text = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * 밸패 직업 모달에 쓸 직업별 변경 항목 (prd.md F5 "직업 상세 모달")
 * { patchId, url, jobs: { 직업: [{ category, skill, target, desc, before, after, type, dir, icon, diffs }] } }
 * 글자는 화면에서 textContent로만 넣고, 그림은 data:image/ 만 남긴다
 */
function pickJobDetails(data) {
  const jobs = {};
  for (const group of data.groups || []) {
    for (const job of group.jobs || []) {
      if (!job?.name) continue;
      jobs[job.name] = (job.items || []).map((item) => ({
        category: text(item.category) || '기타',
        skill: text(item.skill),
        target: text(item.target),
        desc: text(item.desc),
        before: text(item.before),
        after: text(item.after),
        type: item.type === 'change' ? 'change' : 'note',
        dir: item.type === 'change' ? directionOf(item) : 'note',
        icon: typeof item.icon === 'string' && DATA_IMAGE.test(item.icon) ? item.icon : '',
        diffs: (Array.isArray(item.diffs) ? item.diffs : []).map((d) => ({
          label: text(d.label), from: text(d.from), to: text(d.to), good: Boolean(d.good),
        })),
      }));
    }
  }
  const current = data.current || {};
  const url = text(current.url);
  return { patchId: String(current.id ?? ''), url: url.startsWith('https://') ? url : '', jobs };
}

/**
 * 직업 아이콘 — 사이트가 주는 고해상도(jobIconsHD, SVG)가 있으면 그것을, 없으면 64px(jobIcons).
 * 크게 그려도 흐리지 않게 (사용자 결정, 2026-12-07). 그림으로만 쓰도록 isIconSrc()를 통과한 것만 남긴다.
 */
function pickJobIcons(icons, iconsHD) {
  const out = {};
  for (const source of [icons, iconsHD]) { // 뒤(HD)가 앞(64px)을 덮어쓴다
    if (!source || typeof source !== 'object') continue;
    for (const [name, src] of Object.entries(source)) if (name && isIconSrc(src)) out[name] = src;
  }
  return out;
}

/** 최신 패치 요약 { id, date, title, changeCount, jobs: { 직업: { up, down, mixed, other } } } */
function summarizeLatest(data) {
  const current = data.current;
  if (!current) return null;

  const jobs = {};
  let changeCount = 0;
  for (const group of data.groups || []) {
    for (const job of group.jobs || []) {
      const counts = { up: 0, down: 0, mixed: 0, other: 0 };
      for (const item of job.items || []) {
        if (item.type !== 'change') continue;
        counts[directionOf(item)]++;
        changeCount++;
      }
      jobs[job.name] = counts;
    }
  }

  return {
    id: String(current.id),
    // 원래 제목은 그대로 저장하고, 화면에서는 patchLabel()로 짧게 바꿔 쓴다
    date: current.date,
    title: current.title,
    changeCount,
    jobs,
  };
}

/**
 * 공지 제목을 짧게: "11월 18일(수) 업데이트 내역 안내(내용 수정)" → "11월 18일(수) 밸패"
 * "업데이트 내역 안내"부터 끝까지(뒤의 "(내용 수정)" 같은 괄호 포함)를 "밸패"로 바꾼다.
 * 그 문구가 없는 제목은 그대로 둔다.
 */
const UPDATE_NOTICE = /\s*업데이트\s*내역\s*안내.*$/;

export function patchLabel(title) {
  const text = String(title || '').trim();
  if (!text) return '밸패';
  if (!UPDATE_NOTICE.test(text)) return text;
  const short = text.replace(UPDATE_NOTICE, '').trim();
  return short ? `${short} 밸패` : '밸패';
}
