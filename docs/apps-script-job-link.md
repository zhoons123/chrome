# 밸패 사이트에서 직업 페이지 바로 열기 (Apps Script 쪽 수정 안내)

새 탭의 **이번 주 밸패 → 직업 상세 모달 → "밸패 사이트 열기 ↗"** 는 아래 주소로 연다 (prd.md F5).

```
https://script.google.com/macros/s/AKfycbyPTystGY5NtJ3zf8iiDHmhRYHW5jdBD6gO-7SfiSuFvVt9eqp8BUP4PX63by6_b5Xf/exec?patch=13598&job=바드
```

- `patch` 는 사이트가 이미 읽는 값 (패치 고르기와 같음)
- `job` 은 **지금 사이트가 읽지 않는다** — 직업 화면은 클릭으로만 열려서, 이 값이 없으면 첫 화면이 열린다

## 고칠 곳 (사이트 HTML 한 곳만, 서버 `doGet`은 그대로)

Apps Script 편집기에서 사이트 HTML 파일의 `init()` 끝, `render();` 바로 뒤에 아래를 넣는다.
`google.script.url.getLocation`은 웹 앱 페이지에서 주소의 `?job=` 값을 읽는 Apps Script 기본 기능이라 서버 코드를 고칠 필요가 없다.

```js
  // ?job=직업 으로 열면 그 직업 화면을 바로 연다 (로아 새 탭의 밸패 직업 모달에서 연결)
  google.script.url.getLocation((loc) => {
    const job = loc.parameter && loc.parameter.job;
    if (!job) return;
    const k = ROOTS.findIndex((r) => r.jobs.some((j) => j.name === job));
    if (k < 0) return;
    openRoot(k);
    view.job = job;
    renderStage();
  });
```

- `ROOTS` · `openRoot()` · `view` · `renderStage()` 는 사이트에 이미 있는 이름이다 (2026-12-06 사이트 코드 기준)
- 고친 뒤 **배포 → 배포 관리 → 새 버전**으로 다시 배포해야 `/exec` 주소에 반영된다
- 이 수정은 사이트 소유자가 직접 한다. 로아 새 탭은 `?view=json` 읽기만 한다 (agents.md 5장)
