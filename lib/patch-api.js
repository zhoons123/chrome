// 로아 밸패 사이트(Google Apps Script 웹 앱)에서 최신 밸런스 패치 요약을 받는다.
// 읽기 전용 ?view=json만 호출한다. 원본 응답에는 직업 아이콘 이미지가 들어 있어 무거우므로
// 필요한 숫자만 뽑아 작게 줄인 뒤 저장한다.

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
 * 최신 패치 요약
 * { id, date, title, changeCount, jobs: { 직업: { up, down, mixed, other } } }
 */
export async function getLatestPatch() {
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
    date: current.date,
    title: current.title,
    changeCount,
    jobs,
  };
}
