# agents.md — 프로젝트 규칙

이 문서는 이 프로젝트에서 코드를 쓰는 **사람과 AI 모두**가 지켜야 할 규칙이다.
기능의 내용은 `prd.md`, 반복 작업 절차는 `skills.md`를 따른다.

---

## 1. 기본 원칙
1. **`prd.md`가 기준이다.** PRD에 없는 기능은 만들지 않는다. 필요하면 먼저 PRD를 고친다.
2. **필수 조건 3가지를 깨뜨리지 않는다.** 외부 API · 크롬 내장 API · 브라우저 조작이 항상 동작해야 한다.
3. **작게 만들고 바로 확인한다.** 기능 하나를 만들면 `chrome://extensions`에서 새로고침해 직접 확인한 뒤 다음으로 넘어간다.
4. **미정 사항은 추측하지 않는다.** 주간 레이드 목록, 배경 이미지처럼 사용자가 줄 예정인 것은 빈 자리(placeholder)만 만든다.

---

## 2. 기술 규칙
| 항목 | 규칙 |
|---|---|
| 플랫폼 | Chrome Extension **Manifest V3** |
| 언어 | 순수 JavaScript (ES2022) · HTML · CSS |
| 프레임워크 | 사용하지 않는다 (React, jQuery, 빌드 도구 없음) |
| 모듈 | ES Module (`import` / `export`). 서비스 워커는 `"type": "module"` |
| 외부 라이브러리 | 원칙적으로 사용하지 않는다. 꼭 필요하면 파일로 내려받아 `lib/vendor/`에 넣는다 (CDN 금지 — MV3는 원격 코드 실행 불가) |
| 비동기 | `async/await`만 사용 (콜백 방식 크롬 API 대신 Promise 방식 사용) |

---

## 3. 폴더 구조
```
chrome/
├─ manifest.json
├─ background.js          서비스 워커: 알람, 알림, 주간 초기화
├─ newtab/                새 탭 화면 (F1, F2, F7, 위젯)
│  ├─ newtab.html
│  ├─ newtab.css
│  ├─ newtab.js
│  ├─ search.js           검색창 등장 · 자동 완성 목록
│  ├─ shortcuts-view.js   바로가기 추가 · 수정 · 삭제 창 (타일은 없음 — 즐겨찾기 • 북마크 카드로)
│  ├─ patch-modal.js      이번 주 밸패 위젯의 직업 이름을 누르면 뜨는 직업별 변경 내용 모달 (F5, 캐릭터 상세 모달과 같은 액자)
│  ├─ character-modal.js  원정대 숙제 닉네임을 누르면 뜨는 캐릭터 상세 모달 (F3, 최대 1440×900 — 왼쪽 캐릭터 모습 · 아크패시브 · 보석 · 각인 · 아크그리드, 오른쪽 일일/주간 숙제 → 이번 주 레이드 → 원정대 목록)
│  ├─ weather-view.js     날씨 위젯 · 우산 말풍선 · 톱니바퀴 지역 설정 · 새로고침 · 끌기/압핀
│  ├─ weather-modal.js    날씨 위젯의 날짜 · 기온을 누르면 뜨는 날씨 모달: 오늘 크게 + 오늘 포함 7일 카드 · 지역 설정 · 새로고침 (F9)
│  ├─ weather-fx.js       배경 위 날씨 효과 (비 · 눈 · 뇌우 · 안개)
│  ├─ panels.js           위젯 패널 열기/닫기 · 헤더(제목 줄)를 잡고 끌어 옮기기 · 압핀 고정
│  ├─ drag.js             끌어 옮기기 공통 (패널 · 날씨 위젯 · 메모) · 6시 방향 X 버튼으로 끄기
│  ├─ memo.js             메모 카드: 제목 · 내용 저절로 저장 · 끌기/압핀 · 크기 조절 (F12)
│  ├─ memo-tools.js       메모 글자 서식 창(글꼴 · 크기 · 색 · 스타일) · 이모지 창(넣을 곳 제목/내용 · 커서 자리에 넣기) (F12)
│  ├─ restore-view.js     탭 복원: 최근 닫은 탭 5개 팝오버 · 누르면 chrome.sessions.restore (F13)
│  ├─ timer-view.js       타이머 패널: 시 · 분 · 초 입력 · 화살표(누르고 있으면 계속) · 더하기 버튼 · 시작/일시정지/초기화 · 새 탭 위쪽 종료 알림창 (F19)
│  ├─ skin-view.js        테마 고르기: 오른쪽 아래 팔레트 버튼 → 테마 고르는 작은 창 · 오른쪽 위 랜덤테마설정(체크박스 · 확인 · 취소) (F14)
│  ├─ help-view.js        처음 설치 안내(처음 한 번, 9장) · 단축키 도움말(오른쪽 아래 ? 버튼 · ? 키) (F18)
│  ├─ tour.js             처음 안내 2장부터의 실제 화면 시연: 설명하는 요소만 밝히고(SVG 마스크 구멍) 나머지는 어둡게 · 가짜 커서 클릭 · 장마다 시연(PLAYS) · 안내 동안만 기본 테마 라이트 맑은 낮, 아무것도 저장하지 않음 (F18)
│  ├─ close-all.js        모두 닫기 ↔ 다시 열기: 설정 왼쪽 버튼 → 'loa-close-all'로 패널 · 메모 · 날씨 위젯을 한 번에 닫고, 한 번 더 누르면 'loa-reopen-all'로 닫기 전 그대로 (prd.md 4장)
│  ├─ sticker-view.js     스티커: 오른쪽 아래 스티커 버튼 → 창에서 누르거나 끌어 붙이기 · 메모 내용 칸에 놓으면 메모 안으로(쏙) · 끌어내면 툭 · 끌어 옮기기(자리 늘 저장) · 모서리로 크기 조절(비율 유지) · 모서리 바깥으로 기울이기 · 호버 X · 화면 아래 X 버튼(drag.js)에 끌어 놓아 삭제 · 스티커 모두 삭제 버튼 (F15)
│  ├─ google-bar.js       구글 바로가기: 오른쪽 위 공유 · Google 앱(내 즐겨찾기 고치기) · 계정 버튼 (F16)
│  ├─ guestbook-view.js   영지방명록 액자 문구(명판 · 인사말) 고치기: 연필 버튼 → 입력칸 + 취소 · 저장 (F14)
│  ├─ gallery.js          즐겨찾기 • 북마크: 바로가기 + 즐겨찾기 카드가 구체 안쪽 면에 붙어 도는 장면 (F10)
│  ├─ market-view.js      거래소 시세 패널: 관심 품목 · 작은 그래프 · 목표가 · "+ 품목" 검색 (F11)
│  ├─ market-modal.js     품목 카드를 누르면 뜨는 시세 상세 모달 (F11, 최대 1320×800 — 왼쪽 큰 그래프(x 날짜 · y 골드, 커서 말풍선 날짜 → 평균가), 오른쪽 위 품목 검색(등록하지 않은 품목은 미리 보기) · 밑 관심 품목 목록(누르면 왼쪽이 그 품목으로))
│  ├─ market-spark.js     거래소 작은 선 그래프 (패널 품목 줄 · 모달 오른쪽 목록 공통)
│  ├─ auction-view.js     경매장 검색 패널: 관심 조건 · 가장 싼 즉시 구매가 · 매물 수 · 목표가 · "+ 검색" (F17)
│  ├─ auction-modal.js    경매장 모달 (F17, 최대 1320×800 — 왼쪽 지금 매물 10개씩(정렬 · ‹ › · 새로고침 · 별 · 금액 알림), 오른쪽 검색 조건(분류 · 등급 · 티어 · 품질 · 직업 · 이름 · 상세 옵션 3줄) · 관심 조건 목록)
│  ├─ background.js       배경 사진 장면 목록 · 시간대·날씨로 고른 장면 적용
│  └─ theme-init.js       테마를 첫 화면 전에 정함 (일반 스크립트)
├─ popup/                 팝업 (F6)
├─ options/               옵션 화면: API 키, 대표 캐릭터, 알림 설정 (F6)
├─ content/               웹페이지 일정 배너 (F4)
│  └─ banner.js           스타일은 Shadow DOM 안에 함께 들어 있음 (모듈 사용 불가)
├─ lib/                   공통 코드 (화면에 의존하지 않음)
│  ├─ loa-api.js          로스트아크 API 호출
│  ├─ patch-api.js        밸패 사이트 JSON 호출
│  ├─ suggest-api.js      Google 추천 검색어 호출 (자동 완성)
│  ├─ weather-api.js      Open-Meteo 날씨 · 지역 검색 호출 (날씨 위젯)
│  ├─ shortcuts.js        바로가기 목록 저장 · 주소 검사
│  ├─ bookmarks.js        즐겨찾기 화면 카드 목록 = 바로가기 + 즐겨찾기(chrome.bookmarks — 읽기 + 카드 삭제만) · 없을 때 샘플 (F10)
│  ├─ daily-checks.js     오늘의 일정 "오늘 입장" 체크 (다음 05:55까지 알림 끔)
│  ├─ auction.js          경매장 관심 조건 저장 · 가장 싼 즉시 구매가 캐시(30분) · 목표가 확인 (F17, 새 탭 · 서비스 워커 공통)
│  ├─ market.js           거래소 관심 품목 저장 · 시세 캐시(30분) · 목표가 확인 (F11, 새 탭 · 서비스 워커 공통)
│  ├─ timer.js            타이머 상태(끝나는 시각) 저장 · 계산 (F19, 새 탭 · 서비스 워커 공통)
│  ├─ demo.js             체험 모드 샘플 원정대·일정·거래소 시세 (API 키가 없을 때 새 탭에서만 사용)
│  ├─ data.js             캐시를 거쳐 데이터 불러오기 (유효 시간 관리)
│  ├─ checklist.js        레이드 체크 상태 · 주간 초기화
│  ├─ daily-content.js    캐릭터별 일일/주간 숙제 체크 저장 (일일 = 매일 06:00, 주간 = 수요일 06:00에 저절로 풀림)
│  ├─ schedule.js         캘린더 → 오늘 남은 일정 계산
│  ├─ scene.js            시간대 · 날씨 → 배경 장면 · 날씨 효과 고르기
│  ├─ storage.js          chrome.storage 읽기/쓰기
│  ├─ time.js             KST 시간, 주간 초기화 시각 계산
│  └─ dom.js              안전한 DOM 생성 도우미 (textContent만 사용)
├─ data/
│  ├─ raids.js            레벨별 주간 레이드 (사용자 제공 예정)
│  ├─ emojis.js           메모 이모지 창의 분류별 이모지 목록 (F12)
│  ├─ google-apps.js      Google 앱 창의 앱 목록(id · 이름 · 주소) · 처음 즐겨찾기 9개 (F16)
│  └─ dailies.js          일일/주간 숙제 목록 · 기준 레벨(1730) · 초기화 주기(reset)
├─ images/                배경 원본 (라이트 = bern-*.webp 5장, 다크 = petrania-*.webp 2장 — 1457×720, 쿠르잔 · 레퀴엠 · 카단&카멘 · 벨리오나르 · 카다룸 · 림레이크 테마 = kurzan.webp(AI 업스케일) · requiem.webp · kadan-kamen.webp · belionar.webp · kadarum.webp · rimlake.webp(AI 업스케일, 라이트) — 2560×1265) · CREDITS.md(출처 · 라이선스)
│  └─ stickers/          캐릭터 스티커 18장(sticker-1~18.webp, 품질 92) — 사용자가 준 그림의 윤곽을 따라 흰 테두리(25px), 그 밖은 투명 (5~18은 흰 윤곽선 밖 검은 배경을 지움) · 누르는 동안 바뀌는 그림 18장(sticker-n-press.webp — 기존 그림보다 사방 40% 넓은 판) (F15)
├─ fonts/                글꼴: Manrope(영어·숫자) · Wanted Sans(한글) + fonts.css + 라이선스(OFL)
├─ docs/screenshots/      README에 쓰는 화면 사진 (체험 모드 1920×948을 줄인 WebP)
├─ icons/                 확장 프로그램 아이콘 — 사용자가 준 ARKive 그림(별빛 A 문장 + "ARKive" 글자, 2026-12-11)을 줄인 icon16 · 32 · 48 · 128.png, 웹 스토어용 icon128.jpg, 원본 icon-source.png(512px)
├─ prd.md · agents.md · skills.md
├─ copilot-instructions.md
└─ CLAUDE.md               Claude Code가 자동으로 읽는 진입 파일
```
- 외부 API 호출은 **`lib/` 안에서만** 한다. 화면 코드(`newtab/`, `popup/`)에서 직접 `fetch`하지 않는다.
- `chrome.storage` 키 이름은 `lib/storage.js`에 상수로 모아 둔다.

---

## 4. 코드 작성 규칙
- **이름**: 변수·함수는 `camelCase`, 상수는 `UPPER_SNAKE_CASE`, 파일은 `kebab-case.js`
- **주석**: 한국어로, "무엇을"보다 **"왜"**를 쓴다
- **함수**: 한 함수는 한 가지 일만 한다. 30줄이 넘으면 나눌지 검토한다
- **DOM**: 사용자·API에서 온 문자열은 `textContent`로 넣는다. `innerHTML`에 외부 데이터를 넣지 않는다 (XSS 방지)
- **판타지 UI**: 테두리 · 장식 색은 `--gold-*` 변수만 쓴다 (라이트 = 슬레이트 · 네이비, 다크 = 샴페인 골드). 중요한 정보는 `--gold-ink`, 글자는 딥 네이비(`--text` · `--title`), 패널·버튼은 금테(그라데이션 테두리) 규칙을 따른다 (prd.md 4.1). 새 패널도 `.panel.widget`을 쓰면 장식이 자동으로 붙는다
- **CSS**: 색은 CSS 변수로 정의하고 다크/라이트는 새 탭에서 `:root[data-theme="dark"]`, 팝업·옵션에서 `@media (prefers-color-scheme: dark)`로 변수만 바꾼다
- **localStorage 예외**: 첫 화면 전에 동기로 읽어야 깜빡임이 없는 값만 `localStorage`에 둔다 — 새 탭 테마(`loa-newtab-theme`), 마지막으로 고른 배경 장면(`loa-newtab-scenes`), 고른 테마(`loa-newtab-skin`, prd.md F14), 랜덤 테마 설정(`loa-newtab-random` = `{ on, picks }`, prd.md F14). 모두 `newtab/theme-init.js`가 읽는다
- **content script CSS**: 페이지 스타일과 섞이지 않도록 모든 클래스에 `loa-` 접두사를 붙이고, 가능하면 Shadow DOM 안에 넣는다
- **애니메이션**: `prefers-reduced-motion: reduce`를 항상 함께 처리한다
- **시간**: 모든 시간 계산은 **KST(Asia/Seoul)** 기준. `lib/time.js`의 함수만 사용한다

---

## 5. 보안 규칙 (반드시 지킨다)
1. **API 키를 코드, 커밋, README, 스크린샷에 넣지 않는다.** 옵션 화면에서 입력받아 `chrome.storage.local`에만 저장한다.
2. API 키는 `chrome.storage.sync`에 저장하지 않는다 (구글 계정으로 다른 PC에 복사되기 때문).
3. 로그·`console.log`에 API 키나 요청 헤더를 출력하지 않는다.
4. `manifest.json`에 PRD 6장에 없는 권한을 추가하지 않는다. 필요하면 PRD를 먼저 고친다.
5. 밸패 사이트(Apps Script)는 **읽기만** 한다. `sendBugReport` 같은 다른 기능을 호출하지 않는다.

---

## 6. API 사용 규칙
- 로스트아크 API는 **1분 100회 제한**이 있다. 원정대 캐릭터 정보 조회는 한 번에 몰아서 보내지 말고 순서대로 보낸다.
- 모든 API 응답은 `chrome.storage.local`에 **저장 시각과 함께** 저장하고, 유효 시간 안이면 다시 호출하지 않는다.
  - 캐릭터 정보: 6시간 · 전투정보실(모달 — 캐릭터 모습 · 아크패시브 · 보석 · 각인 · 아크그리드, 모달 안 원정대 목록 사진도 이 값): 캐릭터마다 6시간 · 게임 일정: 당일 06:00까지 · 밸패: 6시간(직업 아이콘도 같은 응답에서 따로 저장) · 날씨: 30분(7일 예보도 같은 응답) · 거래소 시세: 30분(날짜별 기록은 하루) · 거래소 분류: 하루
- 오류는 종류별로 화면에 안내한다: 키 없음 / 키 오류(401) / 캐릭터 없음(빈 응답) / 호출 제한(429) / 네트워크 오류
- 아이템 레벨 문자열(`"1,640.00"`)은 `lib/loa-api.js`에서 숫자로 바꿔 내보낸다.

---

## 7. Git 규칙
- 기본 브랜치: `main`. 기능마다 `feat/기능이름` 브랜치에서 작업한다.
- 커밋 메시지: `종류: 내용` (한국어 가능)
  - `feat:` 기능 추가 · `fix:` 버그 수정 · `style:` 화면/CSS · `docs:` 문서 · `refactor:` 구조 변경
  - 예: `feat: 원정대 상위 6명 레이드 체크칸 추가`
- `.gitignore`에 `*.local.*`, `.env`, `secrets*`를 넣는다.

---

## 8. 완료 기준
기능 하나가 "완료"이려면 아래를 모두 만족해야 한다.
- [ ] `chrome://extensions`에서 오류 없이 로드된다 (서비스 워커 오류 포함)
- [ ] 새 탭, 팝업, 옵션 화면의 콘솔에 오류가 없다
- [ ] 다크 모드와 라이트 모드 모두에서 확인했다
- [ ] API 키가 없을 때와 잘못됐을 때 안내 문구가 나온다
- [ ] PRD의 해당 기능 표와 동작이 일치한다
