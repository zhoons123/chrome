# 프로젝트 지시사항 — ARKive (아카이브)

로스트아크 유저용 크롬 새 탭 확장 프로그램이다. 이 프로젝트는 Claude Code로 개발하며, 코드를 작성하기 전에 아래를 따른다.
자세한 기능은 `prd.md`, 규칙은 `agents.md`, 반복 작업은 `skills.md`를 참고한다.

## 언어와 응답
- 설명과 주석은 **한국어**로 쓴다. 코드 식별자는 영어로 쓴다.
- 주석에는 "왜 이렇게 했는지"를 쓴다.

## 반드시 지킬 것
- **Manifest V3** 기준으로만 작성한다. `background.page`, `chrome.extension.getURL`, `executeScript`(MV2 방식) 같은 MV2 API를 쓰지 않는다.
- 순수 JavaScript(ES Module) · HTML · CSS만 사용한다. React, jQuery, TypeScript, 번들러를 제안하지 않는다.
- CDN에서 스크립트를 불러오지 않는다 (MV3는 원격 코드 금지).
- 크롬 API는 Promise 방식(`await chrome.storage.local.get(...)`)으로 쓴다.
- 외부 API 호출(`fetch`)은 `lib/loa-api.js`, `lib/patch-api.js`, `lib/suggest-api.js`, `lib/weather-api.js` 안에만 둔다.
- `chrome.storage` 키는 `lib/storage.js`의 상수를 쓴다. 문자열 키를 직접 쓰지 않는다.
- 시간 계산은 `lib/time.js`의 KST 함수를 쓴다. `new Date().getHours()`로 바로 판단하지 않는다.

## 보안
- **API 키를 코드에 쓰지 않는다.** 예시 코드에서도 `'YOUR_API_KEY'` 같은 자리 표시자 대신 `await getApiKey()`처럼 저장소에서 읽는 코드를 쓴다.
- API 키는 `chrome.storage.local`에만 저장한다 (`sync` 금지).
- 외부 데이터는 `textContent`로 넣는다. `innerHTML`에 API 응답을 넣지 않는다.
- 밸패 사이트(Apps Script)는 `?view=json` GET만 호출한다.

## 로스트아크 API
- 기본 주소: `https://developer-lostark.game.onstove.com`
- 헤더: `{ accept: 'application/json', authorization: \`bearer ${apiKey}\` }`
- 캐릭터 이름은 `encodeURIComponent`로 감싼다.
- 1분 100회 제한 → 여러 캐릭터 조회는 순서대로 보내고 결과를 저장해 둔다.
- `ItemAvgLevel`은 `"1,640.00"` 형태 문자열 → `Number(s.replace(/,/g, ''))`
- 상태 코드별 처리: 401(키 오류), 429(호출 제한), 503(점검), 빈 응답(캐릭터 없음)

## 화면 (새 탭)
- 색은 CSS 변수로 두고, 새 탭의 다크 모드는 `:root[data-theme="dark"]`에서 변수만 바꾼다. 테마 값은 `newtab/theme-init.js`(`window.loaTheme`)만 다룬다.
- 배경 이미지는 원본(라이트 = `images/bern-*.webp`, 다크 = `images/petrania-*.webp`)을 창 너비에 맞춰(`100% auto`) 보여 준다 — 위아래는 조금 잘릴 수 있고, 남는 위아래 가장자리는 같은 사진을 흐리게 (사용자 결정, 2026-12-07). 기본 테마는 라이트 모드.
- 어떤 사진을 쓸지는 `lib/scene.js`의 `pickScene(날씨, 시각)`이 정하고(prd.md F1 "배경 장면 규칙"), `newtab/background.js`가 적용한다. 규칙을 바꿀 때는 PRD 표와 `scene.js`를 같이 고친다.
- 날씨 효과는 `newtab/weather-fx.js`의 `setWeatherEffect()`만 쓴다. 맑음 · 구름 조금 · 흐림은 효과 없음. 기본 테마(`data-skin="default"`)에서만 그린다 — 다른 테마면 `apply()`가 끄고, `data-skin`이 바뀌면 `MutationObserver`로 다시 판단 (사용자 결정, 2026-12-10).
- 검색창은 처음에 숨기고 **마우스 누적 이동 거리 40px 이상**일 때 `.show` 클래스로 나타낸다. **키보드 트리거는 넣지 않는다.** 등장 효과는 CSS만: 입력칸 · 돋보기가 `--reveal`(0.5초) 동안 투명도 · 위치 · 흐림이 풀리고, 같은 시간 안에 `.search-smoke`의 연기 조각(`--smoke` = `--accent`)이 위 줄부터 피었다 사라진다 (`--puff` = `--reveal` − `--sweep`). 흐림 · 투명은 `.search`가 아니라 입력칸 · 돋보기에만 건다 (`.search`에 걸면 연기까지 흐려짐). 돋보기는 글자(⌕) 대신 SVG — 글자는 글꼴마다 위아래로 쏠려 입력칸 세로 가운데에 안 맞음 (사용자 결정, 2026-12-15).
- 애니메이션에는 항상 `@media (prefers-reduced-motion: reduce)` 처리를 함께 쓴다.
- 검색 실행은 `chrome.search.query({ text, disposition: 'CURRENT_TAB' })`. 검색 기록은 저장하지 않는다.
- 검색창 목록: 글자를 입력했을 때만 Google 추천 검색어 (`newtab/search.js`). 빈 칸이면 목록을 띄우지 않는다. 추천 요청은 디바운스하고 `AbortController`로 이전 요청을 취소한다.
- 바로가기 주소는 `lib/shortcuts.js`의 `normalizeUrl()`로 검사해 `http`/`https`만 저장한다 (`javascript:` 주소 차단).

## 판타지 UI · 체험 모드
- 색 방향: 라이트 = Silver White `#F4F5F7` 바탕에 **금색 없이** Deep Navy `#1C2A40`(글자 · 제목 · 고른 버튼) · Royal Navy `#2A4B7C`(중요한 정보 · 링크 · 강조, `--gold-ink` · `--accent`) · Slate Gray(테두리 · 구분선 · 장식 · 설명 글자, `--gold-1` `#8C99AB` · `--gold-2` `#4B6283` · `--gold-line`). 다크 = Obsidian Black `#0F1014` 바탕 + Champagne Gold(`--gold-1` `#D7C08F`)를 테두리와 중요한 정보에만. `--gold-*`는 이름만 금색이고 라이트에서는 네이비 · 슬레이트 값이다 — 새 장식도 이 변수를 쓰면 두 테마가 맞는다. `--gold-text`는 제목색(`--title`). 그 밖에 `--check-done` · `--btn-idle` · `--btn-on`. 글꼴은 `fonts/fonts.css` — 영어·숫자 Manrope, 한글 Wanted Sans (`--font`, 제목은 `--font-title`로 굵게, 기본 글자 굵기는 500 — 400 이하로 쓰지 않는다). CDN으로 불러오지 않는다. 새 탭에 날짜·시계는 넣지 않는다 (사용자 결정, 2026-12-05).
- 카드(패널 · 날씨 위젯 · 버튼 · 즐겨찾기 • 북마크 카드와 조작부(`--orbit-ui-*`) · 팝업 · 옵션 카드) 바탕은 라이트 Silver White `#F4F5F7` / 다크 Obsidian Black `#0F1014` 불투명 (`--card` · `--panel-solid` · `--btn-bg` · `--oc-face-*`, 사용자 결정 2026-12-05). 카드 바깥 테두리는 **2px** (사용자 결정, 2026-12-06) — 새 카드도 2px로. 바깥 테두리 색은 `--edge-1` · `--edge-2`(금테 그라데이션) · `--edge-line`(단색) — 라이트 = 로열 네이비(포인트 색), 다크 = `--gold-*`와 같음. 새 카드 테두리도 `--gold-*` 대신 `--edge-*`를 쓴다. 안쪽 테두리선(패널 · 날씨 위젯 `outline` · 즐겨찾기 화면 카드 `::before`)은 1.5px `--inner-line` (구분선 `--gold-line`보다 진함). 패널 모서리 · 구분선의 SVG 마름모는 변수를 못 쓰므로 색을 직접 쓴다 (라이트 모서리 `%238c99ab` · 구분선 `%232a4b7c`, 다크 `%23d7c08f`).
- SVG 요소는 `lib/dom.js`의 `svgEl()`로 만든다 (`el()`로 만들면 그려지지 않음).
- API 키가 없으면 새 탭은 **체험 모드**: `lib/demo.js`의 샘플 원정대·일정을 쓰고, 체크는 저장하지 않는다. 서비스 워커·팝업에서는 샘플 데이터를 쓰지 않는다 (가짜 알림 방지).

## 날씨 위젯
- Open-Meteo는 키 없이 호출한다. 지역은 설정의 `location`(없으면 `DEFAULT_LOCATION` 서울), 캐시는 30분.
- 한국 도시 검색은 "서울특별시"처럼 정식 이름으로만 잡히므로 `searchPlaces()`가 뒤붙임(시·광역시·특별시…)을 붙여 함께 찾고 인구순으로 정렬한다.
- 날씨 아이콘은 `newtab/weather-view.js`에서 SVG로 직접 그리고, 색은 `--wx-*` 변수로 둔다.
- 끌어서 끄기 (사용자 결정, 2026-12-07): `makeDraggable()`에 `onDrop`을 주면 끄는 동안 6시 방향 X 버튼(`.drop-zone`, 한 개를 같이 씀)이 뜨고, 마우스가 `DROP_RADIUS` 안이면 카드에 `.drop-near`(`--suck-x` · `--suck-y`로 버튼 쪽 `translate` · `scale` — 패널 `transform`과 겹치지 않게 따로 쓰는 속성), 놓으면 `.drop-gone` 뒤 `onDrop(끌기 전 위치)` — 이때 `onEnd`는 부르지 않아 압핀 위치를 버튼 자리로 저장하지 않는다. 패널은 `hide()` + 고정이면 `pins[id] = { ...끌기 전, closed: true }`(새 탭에서 닫힌 채, 버튼으로 열면 `closed`를 지움), 날씨는 `setWeatherHidden(true)`. `makeDraggable()`은 `canStart`가 아니어도 `onGrabEdge()`(가장자리 `EDGE_GRAB` 10px, 스크롤바 · `resize` 카드의 오른쪽 아래 `RESIZE_CORNER` 제외)면 끈다 — 모든 카드 테두리로 끌기(사용자 결정, 2026-12-07), 테두리 위 커서는 `.edge-grab`. `clampPosition()`은 작아진 동안에도 맞게 `offsetWidth`로 재고, 아래로는 위쪽 `KEEP_VISIBLE`(56px)만 화면에 남으면 카드가 브라우저 밑으로 나가도 된다(잘려 보임, 사용자 결정 2026-12-07).
- 날씨 위젯은 `newtab/drag.js`로 끌고, 압핀 위치는 `KEYS.WEATHER_PIN`(패널의 `PANEL_PINS`와 따로 — 서로 덮어쓰지 않게).
- 고정하지 않은 날씨 위젯의 기본 자리는 `placeHome()`(weather-view.js): 위젯 버튼 줄 `#quick` 바로 위 가운데, 간격 `--stack-gap`(34px). `#quick`이 나타나기 전 `translateY`는 빼고 잰다. 이 탭에서 끌었으면(`movedHere`) 되돌리지 않음. 처음엔 `.pre-reveal`로 숨기고 `revealShortcuts()`가 검색창과 함께 뗀다 (사용자 결정, 2026-12-08). 자리는 **내용을 넣은 뒤에** 잰다(먼저 재면 저장된 날씨가 없는 첫 실행에서 오른쪽으로 밀림). 고정한 패널 · 메모 카드도 같은 때 나타난다 — `<html class="pre-reveal">`이 붙어 있는 동안 `.panel.open`을 숨기고 `revealShortcuts()`가 뗀다 (스티커는 처음부터 보임, 사용자 결정 2026-12-09).
- 위젯의 오늘 날짜는 `formatDateLabel()`(KST)로 그리고 1분마다 확인해 자정에 바뀐다. 그 오른쪽에 나침반 아이콘 + `shortPlaceName()`(lib/weather-api.js)으로 줄인 지역 이름 (특별시 · 광역시 · 시 · 군 · 구 · 읍 · 면 · 동 · 리를 뗌, 한 글자만 남으면 그대로).
- 최저/최고 기온은 현재 기온 오른쪽에 굵게(`.wx-now-row`). 검색창 밑 탭 복원 버튼 왼쪽의 "날씨" 카드 버튼(이번 주 밸패 → 날씨 → 탭 복원 → 메모 순)(`#weather-toggle`, `.quick-btn.wx-toggle` — 온도계 아이콘, 끄면 사선, 사용자 결정 2026-12-07; 켜짐 `aria-pressed="true"`는 위젯 버튼 열림 `aria-expanded="true"`와 같은 CSS 규칙, 사용자 결정 2026-12-08)으로 위젯을 켜고 끄며 상태는 `KEYS.WEATHER_HIDDEN`. 꺼도 날씨는 계속 받는다 (배경 장면 · 날씨 효과가 씀).
- 압핀 왼쪽 새로고침 `#weather-refresh`(`.wx-tool.wx-refresh`, `.wx-tools`는 2칸 — 톱니바퀴 오른쪽 위, 밑 줄에 새로고침 · 압핀): `loadWeather({ force: true })`로 30분 캐시를 건너뛰고 다시 그림. 적어도 한 바퀴(`MIN_SPIN_MS`) 돌고 바퀴 끝에서 멈춤, 실패하면 저장된 날씨는 그대로 · 버튼만 잠깐 `.failed` (사용자 결정, 2026-12-09).
- 위젯 안 움직이는 효과는 톱니바퀴 · 새로고침 · 압핀 버튼만 — 해 빛살 돌기 · 말풍선 등장 · 켜고 끌 때 · 처음 나타날 때 효과는 없앴다 (사용자 결정, 2026-12-11). 새 효과를 넣지 않는다.
- 날씨 모달 (사용자 결정, 2026-12-11): 위젯의 날짜 줄 · 기온 줄은 `.wx-open` 버튼(버튼이라 drag.js가 끌기를 시작하지 않음) → `newtab/weather-modal.js`의 `openWeatherModal({ getCache, icon, refresh })` — `<dialog id="weather-modal" class="char-modal weather-modal">`, 최대 1280×800(높이는 내용에 맞춤 `fit-content`). 데이터는 위젯의 캐시만(`data.days` = `getWeather()`가 `forecast_days=7`로 함께 받은 7일, `days`가 없는 예전 캐시는 `loadWeather()`가 다시 받음). 위젯이 그릴 때마다 `updateWeatherModal()`. 머리의 지역 설정은 모달 안 검색칸(`searchPlaces()` → `saveSettings({ location })`, 위젯이 storage 변경으로 다시 받음), 새로고침은 위젯과 같은 `refreshNow()`. Esc는 지역 창부터 닫고 뒤 패널로 넘기지 않는다. 날짜 카드는 `button.wm-day[aria-pressed][data-date]` — 누르면 `pickDay()`가 `selected`를 바꿔 위 상세창(`detailCard()`)을 그 날짜로(날짜는 `12/13` 숫자, 오늘은 지금 기온 · 다른 날은 예상 최고 기온, 오른쪽에 최저 · 최고 · 일교차 · 강수확률 · 예상 강수량 · 미세먼지 순으로 큰 숫자로 — 예상 강수량 칸은 그날 `rainMm`(`precipitation_sum`, 같은 호출 · 0.1mm 단위, 사용자 결정 2026-12-11), 미세먼지는 `lib/weather-api.js`의 `getAirQuality()`(air-quality-api, 같은 30분 캐시의 `data.air`, 실패해도 날씨는 그대로) · `dustGrade()`, 머리에는 지역 이름만 크게), 모달을 열 때마다 오늘부터 (사용자 결정, 2026-12-11).
- 우산 말풍선 기준은 `UMBRELLA_THRESHOLD`(60%). X로 닫은 날짜(KST)는 `KEYS.UMBRELLA_HIDDEN_DAY`.

## 즐겨찾기 • 북마크 (바로가기 · 즐겨찾기 갤러리, prd.md F10)
- 카드 목록은 `lib/bookmarks.js`의 `getGalleryItems()`로만 읽는다 = 바로가기(앞, 폴더 "바로가기") + 즐겨찾기, 같은 주소는 한 번만. `chrome.bookmarks`는 읽기 + **즐겨찾기 카드 삭제만** 한다 (추가 · 수정 금지). 삭제는 `lib/bookmarks.js`의 `removeBookmark(id)`만 — 즐겨찾기 카드(`item.bookmark`)의 왼쪽 위 `.oc-delete` → `#bookmark-confirm` 확인 창(메모 확인 창 `.memo-confirm` 모양) → 확인이면 지우고 `#bookmark-toast` "즐겨찾기가 삭제 되었습니다." (사용자 결정, 2026-12-08). 샘플 · 바로가기 카드에는 없음.
- 바로가기는 검색창 아래에 타일로 두지 않는다. 추가는 즐겨찾기 화면 위쪽 "+ 바로가기"(`#orbit-add`), 수정·삭제는 바로가기 카드의 ⋯ → `newtab/shortcuts-view.js`의 `openShortcutDialog()` (사용자 결정, 2026-12-05).
- 장면은 `newtab/gallery.js`: 처음 만든 Moment 방식(garcy.studio/#/moment 효과, 사용자 결정 2026-12-05). CSS 3D(`preserve-3d`)로 카드마다 `rotateY · rotateX · translateZ(-R)`를 주어 구체 안쪽 면에 붙이고, 구체(`#orbit-cards`)만 매 프레임 돌린다. 뒤쪽 · 가장자리 카드는 `frontness()`로 숨기거나 흐리게.
- "+ 카테고리" 버튼과 카테고리 만들기 창은 없앴다 (사용자 결정, 2026-12-05). 전에 만든 카테고리(`KEYS.SHORTCUT_CATEGORIES`)는 바로가기 창에서 고르고 폴더 버튼의 × 로 지울 수만 있다. 폴더 버튼은 "전체" 고정 + 나머지는 끌어서 순서 변경(`KEYS.GALLERY_FOLDER_ORDER`). 장면에 제목 · 개수 표기는 두지 않는다 (사용자 결정, 2026-12-05). 즐겨찾기 화면을 여는 버튼 이름은 "즐겨찾기 • 북마크".
- 즐겨찾기 화면이 열렸을 때 `<html>`에 붙이는 클래스는 `orbit-mode`. 여는 버튼의 `.orbit-open`과 이름이 같으면 버튼 스타일(여백 · hover transform)이 페이지 전체에 걸려 장면이 밀린다.
- **마법진 · 궤도 고리는 쓰지 않는다** (사용자 결정, 2026-12-05). 카드는 이 프로젝트의 금테 카드.
- 같은 카드를 되풀이해 채우지 않는다. 자리 순서는 `fillOrder()`: 가운데 줄 3장 → 위 2장 → 아래 2장 → 이후 가운데 · 위 · 아래 한 장씩 (사용자 결정, 2026-12-05). 화면에는 최대 120개(`MAX_GALLERY_ITEMS`).
- 좌우 회전 한계 (사용자 결정, 2026-12-12): `yawLimitOf()`가 붙인 자리의 양쪽 끝 θ로 `state.yawLimit`(`{ min, max }`, 시선 yaw = −θ)을 정한다 — `build()`마다(폴더 · 즐겨찾기가 바뀔 때) 다시. 한 바퀴를 다 채우면 `null`(끝없이 돎). 끌 때는 `LIMIT_SLACK`(0.15)만 넘어가고 `frame()`이 되돌린다(관성 · 휠 · 방향키 공통, 위아래 `PITCH_LIMIT`와 같은 느낌). 저절로 움직일 때는 한계의 80%에서 방향을 바꾼다. 검색 `lookAt()`은 한계가 있으면 빈 뒤쪽으로 돌지 않는다.
- 즐겨찾기가 없으면 바로가기 + 샘플 사이트(`SAMPLE_SITES`)와 "샘플" 띠.

## 테마 고르기 · 영지방명록 (prd.md F14)
- 림레이크(`data-skin="rimlake"`)도 같은 방식 — 라이트, 난초 분홍 `%239e3f80` · 모서리 `%23d3a2c4` (사용자 결정, 2026-12-10).
- 카다룸(`data-skin="kadarum"`)도 벨리오나르와 같은 방식 — 라이트, 바다 파랑 `%231b6f94` · 모서리 `%238fbccf` (사용자 결정, 2026-12-10).
- 벨리오나르(`data-skin="belionar"`)만 밝은 사진이라 `SKIN_THEME`이 light — `--bg-light-image`(!important)와 라이트 변수만 자수정 보라로(`%236a4fa3` · 모서리 `%23a596c8`), 모드 전환 버튼 숨김 (사용자 결정, 2026-12-10).
- 쿠르잔 · 레퀴엠 · 카단&카멘(`data-skin="kurzan|requiem|kadan"`, 레퀴엠 에메랄드 `%235fd3a8` · 카단&카멘 청보라 `%238f9cff`, 사진 `images/kadan-kamen.webp`)은 기본 테마의 다크 디자인 그대로 — `theme-init.js`의 `SKIN_THEME`이 `data-theme`을 dark로 두고, CSS는 `--bg-dark-image`(background.js의 인라인 값보다 앞서게 `!important`) · 색 변수 · SVG 마름모 색만 바꾼다(쿠르잔 용암 주황 `%23e07a48`). 모드 전환 버튼은 숨김. 사진은 CC BY-NC-SA(Smilegate) — 출처는 `images/CREDITS.md` (사용자 결정, 2026-12-09).
- 테마는 `<html data-skin="default|guestbook">`. `theme-init.js`가 `localStorage`(`loa-newtab-skin`)에서 첫 화면 전에 넣고, 영지방명록이면 `data-theme`을 light로 둔다(기본 테마의 라이트/다크 선택 `loa-newtab-theme`은 따로 남음). 바꾸기는 `window.loaTheme.setSkin(id)`만.
- 버튼 `#skin-open`(`.dock-btn`, 설정 오른쪽 · 모드 전환 왼쪽 `.skin-wrap` 안, 팔레트 아이콘, 이름표 "테마") → `#skin-pop`(`newtab/skin-view.js`의 `setupSkinPicker()`), 항목 `.skin-item[aria-pressed]` · 미리 보기 `.skin-thumb-*`. 바깥 클릭 · Esc로 닫힘.
- 랜덤 테마 (사용자 결정, 2026-12-11): `theme-init.js`가 `localStorage`의 `loa-newtab-random`(`{ on, picks }`)을 읽어 켜져 있으면 `picks` 중 하나를 같은 확률로 뽑고, `default`면 라이트 · 다크도 반반 — **이 탭에만**(`tabSkin` · `tabTheme`, 저장하지 않음). `setSkin()`(직접 고름)은 뽑힌 값을 지우고 저장, `set()`(모드 전환)은 `tabTheme`만 지운다. 바꾸기는 `window.loaTheme.setRandom({ on, picks })`만(끌 때도 picks는 남김). 화면은 `skin-view.js` — 테마 창 머리 오른쪽 `#skin-random`(켜져 있으면 `aria-pressed`) → 고르는 중(`.skin-pop.picking`, 항목은 `label.skin-item.picking` + 금테 체크박스 `.skin-random-check`, 눌러도 테마는 안 바뀜) + `#skin-random-ok`(하나도 없으면 disabled) · `#skin-random-cancel`(= 랜덤 끄기). Esc는 고르기부터 접고, 바깥 클릭은 저장 없이 닫음.
- 영지방명록 틀은 `.bg` 안의 `.gb-frame`(명판 `.gb-plate` "로아보드" · 띠 `.gb-band` "오셨군요, 모험가님." · 걸쇠 `.gb-clasp` · 양피지 `.gb-paper`)을 CSS로만 그린다 — 게임 그림 파일 금지. 카드 색은 `:root[data-skin="guestbook"][data-theme]`에서 변수만 바꾸고, SVG 마름모 색은 청동(`%23a07040` · `%238a5424`). 날씨 효과 · 모드 전환 버튼은 숨기고, 패널 기본 자리 · `.dock`은 액자 안쪽으로.
- 액자 문구는 `newtab/guestbook-view.js`의 `setupGuestbookText()`: 액자가 `.bg` 안이라 누를 수 없어서 연필 버튼(`#gb-edit-open`, 띠 오른쪽 끝)과 창(`#gb-edit-form` — `#gb-edit-title` 12자 · `#gb-edit-greeting` 40자 · 취소 · 저장)은 따로 `.gb-edit`로 띄운다. 저장은 `KEYS.GUESTBOOK_TEXT` `{ title, greeting }`, 비면 처음 문구, 글자는 textContent. 저장값을 넣기 전에는 `.gb-frame:not(.ready)`로 글자를 숨겨 깜빡임을 막는다.

## 스티커 (prd.md F15)
- `newtab/sticker-view.js`의 `setupStickers()`. 버튼 `#sticker-open`(`.dock-btn`, `.sticker-dock` — 기본 테마는 오른쪽 아래 버튼 줄 바로 위, 모드 전환 버튼이 없는 테마(`data-skin`이 default가 아닌 것)는 그 자리 = 버튼 줄 맨 오른쪽에 같은 높이로, 사용자 결정 2026-12-10) → 창 `#sticker-tray`(`.sticker-pick` 4개, 누르면 가운데쯤 · 끌면 놓은 자리에 붙임). 붙인 스티커는 `#sticker-layer`(z-index 6 — 패널 · 메모 · 모달 밑) 안의 `.sticker`.
- 크기 조절은 X가 없는 세 모서리 `.sticker-size-tl` · `-bl` · `-br`(점은 호버 때만 보이고 잡는 칸은 늘 살아 있음) → `resize()`: 맞은편 모서리를 고정하고 높이 = 너비 × 그림 비율(`aspectOf()`), 가로 · 세로 중 더 끈 쪽을 따름, 너비 `MIN_WIDTH` 60 ~ `maxWidthOf()`(긴 변 `MAX_SIDE` 480 — 세로로 긴 그림은 높이 480에서 멈춤, 예전에 더 크게 저장된 스티커는 그림을 불러온 뒤 줄여 그림, 사용자 결정 2026-12-11) · 화면 밖으로는 안 커짐. 키보드는 + / − (사용자 결정, 2026-12-09).
- 기울이기는 네 모서리 바로 바깥의 보이지 않는 칸 `.sticker-rot-*`(24px, 돌리는 커서) → `rotate()`: 가운데를 축으로 잡은 점이 돈 각도, Shift = `ROT_SNAP` 15°, 0° ± `ROT_ZERO` 4°는 0, 두 번 누르면 0, 키보드 `[` `]` 5°. 각도는 CSS 변수 `--rot`(`.sticker`의 `transform: rotate(var(--rot))`). 기울어진 채 크기 조절은 `turn()`으로 스티커 좌표계에서 계산해 맞은편 모서리를 고정 (사용자 결정, 2026-12-09).
- 누르면 바뀌는 그림 (사용자 결정, 2026-12-12): 스티커마다 `images/stickers/sticker-n-press.webp` — 새 스티커를 더하면 이 그림도 함께 넣는다. 몸통을 누르는 동안(끌기 포함) `press()`가 `.sticker.pressed`를 붙여 `.sticker-press`를 보이고, 적어도 `PRESS_MIN_MS` 600ms. 그림은 마우스를 올렸을 때(`pointerenter`) 불러온다. 파일은 기존 그림 상자보다 사방 40% 넓은 판에 기존 그림과 같은 배율 · 자리로 그린 것 — CSS의 -40% · 180%와 같이 바꿔야 한다.
- 겹치는 순서는 `restack()`의 z-index로만 바꾼다 — 노드를 다시 `append`하면 등장 효과가 다시 돌고 호버가 풀려 깜빡인다. `.just-added`는 `animationend`에서 뗀다.
- 저장은 `KEYS.STICKERS` `[{ id, kind: 1~18, left, top, width?, rot? }]`(새 스티커는 `defaultWidthOf()` = 긴 변 `DEFAULT_SIDE` 180에 맞춘 너비를 바로 저장, width가 없는 예전 것은 그림을 불러온 뒤 같은 크기로 정해 저장 — 사용자 결정 2026-12-12, rot은 -180~180°) — 압핀 없이 끌어 놓을 때마다 저장되고 새 탭마다 그 자리(창이 작으면 화면 안으로만 옮겨 그림, 저장값은 그대로). 배열 순서 = 겹치는 순서(잡은 스티커가 맨 뒤 = 맨 앞).
- 호버 · 포커스 때 오른쪽 위 `.sticker-del`(22px) — 확인 없이 바로 삭제. 끄는 동안은 위젯과 같은 6시 X 버튼(`.drop-zone`) — `drag.js`의 `showDropZone(이름표)` · `trackDropZone()` · `hideDropZone()` · `dropGone()`을 makeDraggable과 같이 쓰고, 이름표만 "여기에 놓으면 삭제". 가까우면 `.sticker.drop-near`로 빨려 들어가고 놓으면 `remove()` (사용자 결정, 2026-12-12 — 스티커 버튼에 놓아 지우던 `trash-*`는 없앰). 스티커 버튼 왼쪽 `#sticker-clear`(휴지통, 이름표 "스티커 모두 삭제") = 확인 · 되돌리기 없이 모두 삭제, 스티커가 없으면 `aria-disabled`로 흐리게. `.sticker-dock`은 flex(모두 삭제 → 스티커), 모드 전환 버튼이 없는 테마는 `.dock`이 그만큼 왼쪽(`right: 142px`, 영지방명록 157px) (사용자 결정, 2026-12-10). 키보드는 방향키(Shift = 4배)로 옮기고 Delete로 지움. 스티커 버튼과 겹치지 않게 패널 `max-height`는 `100vh - 208px`(영지방명록 `- 300px`) — 원정대 숙제 패널은 목록 칸을 `fitRosterHeight()`(newtab.js)가 6번째 상위 카드 끝에 맞추고(그려질 때 · 창 크기 · 글꼴), CSS 한계는 `100vh - 82px`(영지방명록 `- 180px`)이고 열린 동안 z-index 21로 버튼 줄 위 (사용자 결정, 2026-12-10).

- 메모 안 스티커 (사용자 결정, 2026-12-11): 메모 카드는 내용 칸을 `.memo-body-wrap`으로 감싸고 그 위에 `.memo-sticker-box[data-memo-id]`(pointer-events: none — 글자 클릭은 내용 칸으로)를 겹친다. 메모 안 스티커는 `s.memo` = 메모 id, `left` · `top`은 그 칸 기준, `outWidth` = 들어가기 전 너비. 끄는 동안은 어느 스티커든 `.sticker-drag-layer`(z-index 900, 메모 카드가 overflow: hidden이라)로 옮기고, 커서 밑의 열린 메모 내용 칸(`boxUnder()` — 맨 앞 메모)에 `.sticker-target`, 끄는 스티커는 `setPreview()`가 `.to-memo` + 인라인 `scale`(= `fitWidth()` / 지금 너비) · `translate`(커서 자리가 그대로 남게 (1 − k) × (잡은 점 − 가운데))로 미리 작아지고 그림이 흔들리며(`sticker-pull`), 놓으면 `dropInto()`의 쏙 효과가 그 모양에서 이어 받는다(사용자 결정 2026-12-11), 놓으면 `dropInto()` — 다른 곳에서 왔으면 내용 칸 너비의 `FIT_RATIO`(40%)까지 작아지며 WAAPI로 쏙(+ 칸에 `.sticker-gulp`), 같은 메모 안 이동은 효과 없이. 메모 안 스티커가 내용 칸 밖으로 나가는 순간 `popOut()`이 `outWidth`로 툭. 메모 안 크기 한계는 `MIN_IN_MEMO` 28px ~ 칸 너비(`limitsOf()`), 좌표 계산은 `originOf()` · `hostSize()`로 칸 기준. 메모 카드는 만들 때 `loa-memo-card`, 지울 때 `loa-memo-removed` 이벤트를 보내고 sticker-view.js가 듣는다(지운 메모의 스티커는 함께 삭제). "스티커 모두 삭제"는 메모 밖 스티커만. 움직임 줄이기면 효과 없이.

## 처음 설치 안내 · 단축키 도움말 (prd.md F18)
- `newtab/help-view.js`의 `setupHelp({ openOptions })`. 두 창 모두 캐릭터 상세 모달 액자(`.char-modal`)를 그대로 쓰고 크기만 `.help-modal` · `.onboarding`으로 (사용자 결정, 2026-12-11).
- 처음 안내 `#onboarding`: `KEYS.ONBOARDED`가 없을 때만 새 탭을 열면 한 번. 10장(시연이 이어지는 장은 한 장 — `customize` 런처 · 커스터마이징 창(창은 `launcher-view.js`의 `previewWidgetEdit()`로 저장 없이 열고, 숨기기 · 체크 빼기는 모양만, 옮긴 버튼은 `undo`로 제자리), `arrange` 옮기기 · 압핀 · 닫기 셋(X 버튼 · 위젯 버튼 · 모두 닫기 — 모두 닫기는 저장이 생기므로 진짜 버튼을 누르지 않고 모양만), `decorate` 메모 · 스티커(스티커는 화면에 크게 붙여 `.tour-sticker.pressed`로 표정을 두 번 보여 준 뒤 메모 안으로), `start` 체험 모드 · API 키)은 `STEPS`(`{ img | play, title, text }`, 문구는 사용자가 준 그대로). dialog는 `show()`(모달 아님 — 뒤 화면을 실제로 조작해 보여 주려고). 1장은 가운데 카드, 2장부터 `.onboarding.docked` = 화면 아래 가운데 작은 안내 카드(최대 720px, `guideCard()` — 글자 써지기 · ▼ · 바깥 눌러 넘기기는 없앰, 사용자 결정 2026-12-12). 시연은 `newtab/tour.js`: `startTour()`가 막(`.tour-block`) · 어둡게 하는 SVG 마스크(`.tour-dim`, 요소마다 구멍) · 테두리(`.tour-ring`) · 가짜 커서(`.tour-cursor`)를 만들고 `<html class="tour">` + 기본 테마 · 라이트 · 맑은 낮으로 잠깐 바꾼다. `playStep(name)`은 `PLAYS[name]`을 돌리고, 장이 바뀌면 `run` 토큰으로 멈춘 뒤 `undo` 목록으로 되돌린다(열었던 패널 · 창 닫기, 임시 속성 되돌리기 — 움직임이 끝난 뒤에도 `c.anim()` · `alive()`로 다시 확인해 닫힌 뒤 패널을 다시 열지 않게). 시연은 저장하지 않는다 — 메모 · 스티커는 가짜 노드, 압핀 · 테마는 `tempAttr()`. 어떻게 닫든 `close` 이벤트에서 `endTour()` + 본 것으로 저장. Esc는 `stopImmediatePropagation`(뒤 패널 · 창을 닫지 않게).
- 단축키 도움말 `#help-dialog`: 버튼 `#help-open`(`.dock` 맨 왼쪽, 이름표 "도움말") 또는 `?` 키(입력칸 · 다른 dialog가 열려 있으면 무시). 목록은 `SHORTCUTS` 한 곳만 — 조작을 바꾸면 여기도 고친다. 키는 `<kbd>`, 끌기는 그림 키 `MOUSE_DRAG`(`.hp-mouse`). 배열 순서 = 배치(앞 2개가 윗줄에 넓게, 나머지 3개가 아랫줄). "처음 안내 다시 보기" = `#help-onboarding`.
- 두 창의 Esc는 `stopPropagation`으로 뒤 패널을 닫지 않는다. 움직임 줄이기면 넘김 효과 없음.

## 모두 닫기 (prd.md 4장)
- `newtab/close-all.js`의 `setupCloseAll()`. 버튼 `#close-all`(`.dock-btn`, 설정 왼쪽, 이름표 "모두 닫기")을 누르면 `document`에 `loa-close-all` 이벤트만 보낸다 — 닫기는 각 모듈이 듣고 자기 규칙대로: `panels.js`(열린 패널 모두 `hide()`, 고정이면 `pins[id].closed = true`) · `memo.js`(열린 메모 모두 `hide()`, 고정이면 `pin.closed`) · `weather-view.js`(`setWeatherHidden(true)`). 끌어서 끄기(6시 X)와 같은 규칙. 떠 있는 카드가 없으면 버튼에 `aria-disabled` — `.panel.open`(메모 카드 포함) · `#weather:not(.off)`를 `MutationObserver`로 지켜봄 (사용자 결정, 2026-12-10).
- 고정한 패널 · 메모를 자기 버튼으로 닫아도 같은 규칙(`closed: true` — 새 탭에서 닫힌 채, 다시 열면 풀림, 사용자 결정 2026-12-14). 처음 안내(`.tour`)의 시연 클릭은 저장하지 않는다.
- 다시 열기: 닫기 전 `snapshot()`(패널 · 메모의 id와 `offsetLeft/Top` — 등장 transform을 빼고 잼, z-index 순서 · 날씨 켜짐)을 이 탭 메모리에만 두고 버튼은 `data-mode="reopen"`(이름 "다시 열기", 아이콘 `.ca-icon-reopen` — 카드 + 되돌리는 화살표). 한 번 더 누르면 `loa-reopen-all`(detail = 그 기억) → 패널 `show()` + 고정 안 한 패널은 `place()` · 메모 `show()` + `clampPosition()` · 날씨 `setWeatherHidden(false)`. 그사이 카드를 직접 열면 기억을 지우고 "모두 닫기"로. SVG 아이콘은 `.hidden` 속성이 없어 `toggleAttribute('hidden')`로 바꾼다.

## 구글 바로가기 (prd.md F16)
- `newtab/google-bar.js`의 `setupGoogleBar()`. 오른쪽 위 `#gbar`(`.gbar`, top 14 · right 18, z-index 35 — 패널 위 · 메모 밑) 안에 `#gbar-share` · `#gbar-apps` · `#gbar-account`(`.dock-btn.gbar-btn`, 40px). `pre-reveal` 동안 숨김. 위젯 패널 기본 자리는 이 줄 밑(`.panel { top: 66px }`).
- 앱 창 `#gbar-pop`: 앱 목록은 `data/google-apps.js`(`GOOGLE_APPS` · `DEFAULT_FAVORITE_APPS`)만, 아이콘은 `faviconUrl()`(Google 로고 파일 금지) — 크롬에 아이콘이 없으면(`fillMissingIcon()`: 없는 주소 `NO_ICON_PAGE`의 기본 그림과 픽셀이 같거나 못 불러오면) `remoteFaviconUrl()`(lib/shortcuts.js, gstatic)로 바꾸고, 그것도 실패하면 기본 그림 (사용자 결정, 2026-12-15). `remoteFaviconUrl()`은 Google 앱 창에만 — 사용자 바로가기 · 즐겨찾기 주소를 Google로 보내지 않게. "내 즐겨찾기" 순서는 `KEYS.GOOGLE_FAVORITE_APPS`, 연필(`.gbar-edit`)로 고치기 상태 — × 빼기 · + 넣기. 열린 동안 `<html class="gbar-open">`으로 z-index 999. 바깥 클릭 · Esc(capture + stopPropagation)로 닫힘. 앱은 새 탭으로(`target="_blank"`).
- 공유는 `navigator.share` → 안 되면 클립보드 복사 + `#gbar-toast`. 계정은 `chrome.tabs.create(GOOGLE_ACCOUNT_URL)`. 진짜 계정 창 · 프로필 사진은 확장 프로그램에서 띄울 수 없어 넣지 않는다(identity 권한 없음, 사용자 결정 2026-12-10).

## 탭 복원 (prd.md F13)
- `newtab/restore-view.js`의 `setupRestore()`. 버튼 `#restore-open`(`.quick-btn.restore-open`, `.restore-wrap` 안 — 날씨와 메모 사이, 사용자 결정 2026-12-08)은 `aria-expanded`로 위젯 버튼과 같은 켜짐 효과, 팝오버 `#restore-pop` · 목록 `#restore-list`. `chrome.sessions.getRecentlyClosed()`에서 이 새 탭 자신(`chrome.runtime.getURL('')` · chrome://newtab)을 빼고 최근 5개(`MAX_ITEMS`), 누르면 `chrome.sessions.restore(sessionId)`. 바깥 클릭 · Esc로 닫힘, 키보드로 열 때만 첫 항목에 포커스. 저장하는 값 없음. 아이콘은 `faviconUrl()`(lib/shortcuts.js), 제목 · 주소는 textContent.

## 위젯 런처 · 커스터마이징 (prd.md F20)
- `newtab/launcher-view.js`의 `setupLauncher()`. 버튼 `#widget-toggle`(숨기기/보이기) · `#widget-edit-open`(커스터마이징)은 `.search` 안 `.launcher` — 검색창 입력칸은 그만큼 `padding-right`. 창은 `#widget-edit`.
- 위젯 버튼을 새로 만들면 `ITEMS`와 `DEFAULT`에도 더한다(없으면 고르기 · 순서에서 빠짐). 옮기는 단위는 `sel` — 탭 복원 · 메모는 감싼 상자(`.restore-wrap` · `.memo-btns`)째로.
- 처음 안내 5장 시연은 `previewWidgetEdit()`만 쓴다 — `openEdit()`은 숨긴 버튼을 꺼내며 저장하므로.
- 저장은 `KEYS.WIDGET_LAYOUT` `{ top, bottom, off }`(뺀 버튼도 순서는 남음) · `KEYS.WIDGET_BUTTONS_HIDDEN`. 화면은 뺀 버튼에 `data-unused`, 모두 숨김은 `<html class="widgets-off">` — 둘 다 CSS가 `:root:not(.tour)`에서만 숨겨 처음 안내에서는 모두 보인다.
- 숨겨도 줄 높이(`min-height: 40px`)와 즐겨찾기 자리는 남긴다 — 날씨 카드 `placeHome()`이 `#quick` 자리를 재고, 세로 가운데 맞춤이라 자리가 없어지면 검색창이 움직인다.
- 체크를 빼면 `loa-close-panel`(detail = 패널 id) → `panels.js`가 모두 닫기와 같은 규칙으로 닫는다.

## 메모 (prd.md F12)
- `newtab/memo.js`의 `setupMemo()`. 메모는 여러 장 — `KEYS.MEMOS` = `[{ id, title, body, pin: { left, top, closed? } | null, size: { width, height } | null }]` 하나에 모두 저장(예전 한 장짜리 `KEYS.MEMO` · `MEMO_PIN` · `MEMO_SIZE`는 처음 열 때 첫 메모로 옮기고 지운다). 카드는 `makeCard()`가 `<article class="panel widget memo" data-memo-id>`로 만든다 — 패널 액자 · 끌어서 끄기 CSS를 그대로 쓰고, `panels.js`는 `.quick-btn[data-panel]`만 다루므로 메모를 건드리지 않는다(바깥 클릭 · Esc로 닫히지 않음).
- 여는 버튼 `#memo-open`(위젯 버튼과 같은 `.quick-btn` 모양, `data-panel` 없음) = 모두 열기/모두 닫기, 마우스를 올리면(`.memo-btns:hover` · `:focus-within`) 오른쪽에 `#memo-add`(+) = 한 장 추가(제한 없음). 검색창 → 메모 → 즐겨찾기 사이는 위젯 버튼 → 검색창과 같은 `--stack-gap`(34px).
- 제목은 `input.memo-title`(placeholder "제목", 가운데, `field-sizing: content`라 남는 제목 줄을 잡고 끈다), 내용은 `textarea.memo-body`(placeholder "내용을 입력해주세요."), 그 밑 `.memo-delete` "메모 삭제" → `#memo-confirm` dialog(문구 · 취소 · 확인 그대로) → 확인이면 지우고 `#memo-toast` "메모가 삭제 되었습니다."(누르거나 2초 뒤 사라짐). 저장 버튼 없이 입력 0.4초 뒤 · blur · `pagehide`. 다른 탭 변경은 `storage.onChanged`로 받아 카드를 더하고 빼며, 포커스 중인 칸은 덮지 않는다.
- 카드는 `z-index: 40`부터(메모끼리는 누른 것이 앞) 늘 패널 위, 6시 방향 X 버튼(`.drop-zone`)은 그보다 위. 크기는 네 모서리 손잡이 `.card-resize-tl|tr|bl|br`(`setupResize()` — 맞은편 모서리 고정, 최소는 CSS min-width · min-height 250, `box-sizing: border-box`, drag.js는 손잡이 위에서 끌지 않음, 사용자 결정 2026-12-11), `ResizeObserver`로 메모마다 저장. 압핀 · 끌어서 끄기는 패널과 같은 규칙(메모마다 `pin.closed`). 압핀 왼쪽 `.memo-min` = 최소화/최대화(메모의 `min`, 카드에 `.minimized` — 제목 줄만 남고 너비는 제목 4글자(`4.6em`, 넘치면 …) + 두 버튼, `resize: none`, 그동안 `ResizeObserver`는 크기를 저장하지 않는다). 최소화했을 때만 최대화 버튼 왼쪽에 `.memo-close`(X) — `askDelete()`로 "메모 삭제"와 같은 확인 창 (사용자 결정, 2026-12-08).

- 글자 서식 · 이모지 (사용자 결정, 2026-12-11): `newtab/memo-tools.js`. 서식 버튼 `.memo-fmt`(최소화 왼쪽, 최소화하면 숨김) → `#memo-fmt-pop` — 글꼴(`MEMO_FONTS`, 이 PC 글꼴만) · 크기 12~36 · 색 · 굵게/기울임/밑줄/취소선. 메모의 `format`에 저장하고 `applyMemoFormat()`이 내용 칸 전체에 인라인 스타일로 (textarea라 부분 서식 없음). 이모지 버튼 `.memo-emoji`(메모 삭제 왼쪽) → `#memo-emoji-pop` — 맨 위 넣을 곳 `.mt-target`(제목 · 내용), 분류 탭(목록은 `data/emojis.js`만), 최근 24개 `KEYS.MEMO_RECENT_EMOJIS`. `trackCaret()`이 칸마다 커서 자리를 기억하고 칸을 누르면 넣을 곳이 그 칸으로, 이모지는 `setRangeText()`로 그 자리에 넣고 `input`을 보내 저장 (maxlength 넘으면 안내만). 두 창은 body에 하나씩, 바깥 클릭(같은 메모 카드 안은 바깥 아님) · Esc(capture + stopPropagation)로 닫힘.

## 숙제 체크리스트
- 원정대 목록 → 캐릭터별 직업·아이템 레벨·전투력 → 아이템 레벨 내림차순.
- 레이드 체크칸은 **아이템 레벨 상위 6명**에게만 표시한다.
- 캐릭터마다 한 주에 **3개까지만 체크** (`WEEKLY_CLEARS_PER_CHARACTER`). 3개를 체크하면 나머지(예: 성당)는 비활성화. 진행률은 `raidQuota()` · `clearedCount()`로 캐릭터마다 최대 3개씩 센다 (6명 모두 3개 이상이면 18개).
- 레이드 데이터는 `data/raids.js`에서만 읽는다. 레이드 이름이나 레벨을 코드에 직접 쓰지 않는다.
- 주간 초기화는 **수요일 06:00 KST**. 알람 외에도 화면을 열 때 마지막 초기화 시각과 비교해 놓친 초기화를 처리한다.
- 닉네임(`.char-name` 버튼)을 누르면 캐릭터 상세 모달(`newtab/character-modal.js`, `<dialog id="char-modal">`, 최대 1440×900). 체크는 패널과 같은 `checkStore`를 `characterModalContext()`의 `onToggle`로 거쳐 바꾸고 패널을 다시 그린다 — 모달에서 따로 저장하지 않는다. 모달 안 Esc는 `stopPropagation`으로 뒤 패널을 닫지 않고, `panels.js`는 `dialog` 안 클릭을 패널 안쪽으로 본다.
- 모달 왼쪽(캐릭터 모습 · 아크패시브 · 보석 · 각인 · 아크그리드)은 `lib/loa-api.js`의 `getArmory()` 한 번(`filters=profiles+engravings+gems+arkpassive+arkgrid`). 아크그리드가 없는 예전 캐시는 `isFresh()`가 다시 받게 한다. 코어 효과는 `coreOptions()`가 코어 `Tooltip`(JSON 문자열)의 글자에서 `[nP]` 줄을 찾아 `[{ point, text }]`로 — 말풍선(`.cm-core-tip`)에서 코어 포인트가 모자란 구간은 `.off`(회색). 캐시는 `lib/data.js`의 `ARMORY_STORE`(`KEYS.CACHE_ARMORY`, 캐릭터마다 6시간, 최근 30명만), 체험 모드는 `lib/demo.js`의 `createDemoArmoryStore()`(그림 없음). 응답 이름 · 설명의 HTML 태그는 `stripTags()`로 떼고 textContent로만 넣는다. 그림은 `https://`로 시작하는 주소만 `<img>`로. 레이드 입장 레벨 사다리는 없앴다 (사용자 결정, 2026-12-06). 원정대 패널 진행률 줄의 "원정대 목록" 버튼(`#roster-list-open`)은 `openRosterModal()`로 모달을 원정대 목록 판부터 연다(이때 돌아가기 · Esc는 모달까지 닫음). 오른쪽 아래 구석의 "원정대 목록" 버튼(`#cm-roster-open`, 오른쪽 칸 너비를 채우는 가로로 긴 버튼 — `justify-self: stretch` · `align-self: end`, 사용자 결정 2026-12-07)은 모달 안 `#cm-roster` 판을 덮어 띄운다(모달은 닫지 않음). 카드의 직업 이름 왼쪽에 직업 아이콘(`lib/data.js`의 `getJobIcons()` — 밸패 응답의 `jobIconsHD`(고해상도 SVG, 있으면) · `jobIcons`(64px)를 `KEYS.CACHE_JOB_ICONS`에 따로 저장, `lib/patch-api.js`의 `isIconSrc()`(base64 그림 · 인코딩된 SVG)를 통과한 것만, `.cm-roster-job-icon`은 글자 칸 맨 위(최대 44px), 그 밑으로 직업 칩 · 닉네임 · 레벨 · 전투력(숫자만)), 지금 캐릭터는 눈 모양 아이콘(`svgEl`, 카드 위쪽, 둥근 테두리 없음). 상세 모달 왼쪽 위 직업 이름 왼쪽에도 같은 아이콘(`.cm-job-icon`, 모달을 열 때 `jobIcons()`로 읽음). 카드를 누르면 컨텍스트의 `openCharacter(이름)`으로 그 캐릭터로 바뀐다. 한 페이지 20명(`ROSTER_PAGE_SIZE`, 5열 × 4줄, `--cols` · `--rows`를 1fr로 나눠 빈틈없이), 넘으면 ‹ › 페이지. 카드 오른쪽 사진은 `armoryStore.cached()` 그림을 쓰고, 저장된 게 없는 캐릭터만 `loadRosterPhotos()`가 한 명씩 받는다(오류가 나면 멈춤, 페이지를 넘기거나 닫으면 `photoRun`으로 중단). 그림을 못 불러오면 직업 첫 글자 자리. Esc는 dialog의 `cancel`에서 목록부터 닫는다. 보석은 겁 묶음 · 작 묶음(`GEM_GROUP`)으로 나눠 줄을 따로 쓰고, `gemColumns()`가 5칸부터 모두 합쳐 3줄(`GEM_MAX_ROWS`) 안에 들게 칸 수를 정한다. 보석 칸 제목은 `보석 (n겁, n작)`(`gemShort()`로 셈, 멸 → 겁 · 홍 → 작). 보석은 `10겁` · `8작`처럼 레벨 + 한 글자(`gemShort()` — 겁화 겁 · 작열 작 · 멸화 멸 · 홍염 홍, 광휘처럼 이름에 없으면 효과 글자로 피해 → 겁 · 재사용 → 작)이고, 마우스 · 키보드 포커스 때 CSS 말풍선(`.cm-gem-tip`)에 이름 · 등급 · 스킬 · 효과 · 추가 효과.
- 원정대 패널 상위 6명 카드에도 레이드 칸 왼쪽에 일일/주간 숙제 칸(`dailyChips()`, 이름은 `data/dailies.js`의 `short` — 카던 · 가토 · 할모시). 모달과 같은 `dailyStore`라 한쪽 체크가 다른 쪽에 반영되고, 진행률(`weeklyProgress()`)에는 세지 않는다. `.roster`는 3칸(정보 · 일일 · 레이드) subgrid.
- 모달의 일일/주간 숙제 (칸 제목 "일일/주간 숙제"): 목록 · 기준 레벨은 `data/dailies.js`만 (1730 이상 혼돈의 균열 · 가디언 토벌 · 할의 모래시계 / 미만 쿠르잔 전선 · 가디언 토벌). 저장은 `lib/daily-content.js`의 `createDailyStore()` (`KEYS.CHARACTER_DAILIES`, 체험 모드는 `persist: false`). 숙제마다 체크만 — 초기화 주기는 `data/dailies.js`의 `reset`(`daily` = 매일 06:00 · `weekly` = 수요일 06:00, 할의 모래시계만 weekly). 그 기간의 시작 시각(`periodKey()`)을 적어 두고 비교해 저절로 풀린다. 휴식 게이지 · 시련의 모래 개수는 넣지 않는다 (사용자 결정, 2026-12-06).

## 오늘의 일정
- 카오스게이트는 열리는 날이면 **매 정시** 시작으로 본다. 캘린더 시각은 `lib/schedule.js`의 `withHourlyChaosGate()`가 하루(06:00~다음 06:00) 매 정시로 바꾸고, `lib/data.js`가 캐시를 읽을 때마다 거친다 (사용자 결정, 2026-12-05).
- 알림은 모든 종류가 설정의 `leadMinutes`분 전 — 카오스게이트도 (사용자 결정, 2026-12-07, 예전 `FIXED_LEAD_MINUTES`는 없앰). 고를 수 있는 값은 `lib/storage.js`의 `LEAD_MINUTE_CHOICES`. 오늘의 일정 패널 제목 오른쪽(`#schedule-meta`)은 `drawAlertSetting()`이 `알림 설정 [N분 ▾] 전` select(`.lead-select`)를 한 번만 만들고 고르면 `saveSettings()` — 서비스 워커는 `storage.onChanged`로 알림을 다시 예약한다.

## 이번 주 밸패 — 직업 상세 모달 (prd.md F5, 확정 2026-12-08)
- 위젯의 직업 이름(`.patch-job-name` 버튼)을 누르면 `newtab/patch-modal.js`의 `openPatchModal()`. 액자 · 닫기 · 두 칸은 캐릭터 상세 모달의 `.char-modal` · `.char-modal-inner` · `.char-modal-body`를 그대로 쓴다 (통일성).
- 데이터는 같은 `?view=json` 응답에서 `lib/patch-api.js`의 `pickJobDetails()`가 직업별 항목만 골라 `KEYS.CACHE_PATCH_JOBS`에 저장(`getPatchJobs()`), 호출을 늘리지 않는다. 글자는 textContent, 그림은 `data:image/`만.
- 항목 카드는 아이콘 없이, 분류 안에서 `directionColumns()`가 버프 · 너프 · 조정 · 안내끼리 묶어(`.pm-dir-col`, 묶음은 위아래) 묶음 안 카드는 가로로 놓는다(`.pm-items` auto-fill 290px · `align-items: start` — 펼쳐도 같은 줄 다른 카드 높이 그대로). 같은 묶음 카드는 `equalizeCards()`가 가장 큰 카드 높이를 `--pm-card-h`(min-height)로 맞추고(펼친 만큼은 빼고 잼, 창 너비가 바뀌면 다시), 카드 안은 제목 위 · 설명 · 수치(`.pm-item-body`) 가운데 · "바뀐 문장 보기" 아래. 왼쪽 글자는 "밸패 사이트 열기"(`.cm-roster-open`)와 같은 15px, 제목만 더 크게. 오른쪽(`.pm-side` 제목 · 카드 · 공지 원문)도 15px. 머리(`.pm-head`)는 고정 · 카드만 `.pm-scroll`에서 스크롤(좁은 창 ≤1180px은 본문 전체가 스크롤되고 머리는 sticky), 안쪽 상자는 안쪽 테두리선 안으로 들여(`margin: 11px`) 내용이 선 위로 안 올라오고 닫기 버튼은 제자리, 링크(`.pm-links`)는 오른쪽 맨 아래 · 칸 너비를 꽉 채움(`justify-self: stretch`). 오른쪽 "한눈에 보기"(방향) · "분류" 카드를 누르면 `state.dir` · `state.cat`로 거른다(다시 누르면 전체). "밸패 사이트 열기"는 `?patch=번호&job=직업` — 사이트가 `job`을 읽으려면 Apps Script 쪽 수정(`docs/apps-script-job-link.md`).

## 거래소 시세 (prd.md F11)
- API는 `lib/loa-api.js`의 `getMarketCategories()` · `searchMarketItems()` · `getMarketStats()`. 현재 최저가는 검색 응답에만 있어서 시세 갱신도 품목 이름으로 검색해 같은 `id`를 고른다. 날짜별 평균가는 하루에 한 번만 받는다 (`statsDay`). `getMarketStats()`는 0골드인 날을 버리고 기록 묶음 중 값이 있는 날이 가장 많은 것을 고른다(각인서는 0원 묶음이 앞에 옴). 화면은 `chartStats(quote)`로 0원 날을 한 번 더 걸러 그린다.
- "+ 품목" 검색은 `searchMarketByName()`: 전체 분류면 분류 없이 한 번 → 거절되면 큰 분류마다, 이름은 `squashName()`(띄어쓰기 제거)으로 비교. 검색어는 입력 그대로 → 가장 긴 낱말 → 앞 두 글자 순, 한 번에 최대 40회 호출. 결과의 `categoryCode`를 저장해 시세 갱신도 그 분류로 한다.
- 관심 품목 · 시세 캐시 · 목표가 확인은 `lib/market.js`만 (`KEYS.MARKET_WATCH` · `KEYS.CACHE_MARKET` · `KEYS.CACHE_MARKET_OPTIONS`). 품목은 최대 10개(`MAX_WATCH`), 시세 호출은 순서대로 하나씩.
- 화면은 `newtab/market-view.js`. 데이터는 store를 거쳐서만 — 키가 있으면 `MARKET_STORE`, 없으면 `lib/demo.js`의 `createDemoMarketStore()`(저장 · 알림 없음).
- 품목 카드(`.mk-row.opens`)를 누르면 `newtab/market-modal.js`의 `openMarketModal({ watch, data, demo, id })` — `<dialog id="market-modal">`, 캐릭터 상세 모달과 같은 액자, 최대 1320×800. 왼쪽(`.mm-main`) = 고른 품목의 시세 · 큰 그래프(남는 높이를 모두 그래프에), 오른쪽(`.mm-side`) = 위 품목 검색(`.mm-finder` — `createFinder()` · `runFinder()`가 `actions.search()`로 찾고 결과는 `.mm-found`, 등록한 품목은 "등록됨"이고 누르면 `select(id)`, 아니면 `previewItem()`이 검색 결과의 현재 최저가로 먼저 그리고 `actions.preview()`(`lib/market.js`의 `previewQuote()` — 날짜별 평균가 한 번, 저장 안 함 · 체험 모드는 샘플)로 그래프를 채움, 별을 누르면 등록) · 밑 관심 품목 목록(`.mm-pick`, 작은 그래프는 `newtab/market-spark.js`의 `sparkline()`) — 카드를 누르면 `select(id)`로 모달을 닫지 않고 왼쪽만 바뀐다(지금 품목은 `.on`, 목록 스크롤 자리는 유지). 900px 이하 창은 목록이 그래프 밑으로. 머리 줄은 "거래소 시세"(`.mm-eyebrow`) → 이름 + 오른쪽 현재 최저가(`.mm-name-row`), 오른쪽 위 새로고침(`.mm-refresh` — `actions.refreshItem()` → store의 `refreshItem` = `lib/market.js`의 `refreshMarketItem()`, 그 품목만 현재 최저가 · 날짜별 평균가를 다시 받음, 등록한 품목만 저장 · 체험은 샘플, 사용자 결정 2026-12-07; 아이콘은 `finishSpin()`으로 적어도 2바퀴(`MIN_SPIN_TURNS`) · 바퀴가 끝나는 자리까지 돌고, 다시 그려져도 `--spin-delay`로 각도를 이어 감, 사용자 결정 2026-12-08) → 별(`.mm-star`)(종 버튼은 없앰, 사용자 결정 2026-12-07) — 저장은 모달이 직접 하지 않고 패널이 넘겨준 `actions`(`market-view.js`의 `modalActions`: register · unregister · setTarget, 같은 store → `reload()`)로만. 별로 뺀 품목은 `pick()`이 이전 값(`registered: false`)으로 계속 보여 줘 다시 등록할 수 있다. "거래소 시세"는 테두리 + 포인트 색(`--accent`) 바탕 배지, 이름 밑 등급 줄은 없음. 기간 · 최저 · 최고 · 평균(2×2, `.mm-stats`) 옆 남는 자리에 늘 보이는 금액 알림 설정 카드(제목 "금액 알림 설정", `.mm-overview` → `alertCard()`, `.mm-alert`: 금액 칸(`#mm-alert-price`) → 밑 줄에 방향 · 저장 · 알림 끄기, 저장 뒤 포커스는 금액 칸). 저장은 목표가(`store.setTarget`)와 같고 알림은 서비스 워커. 버튼 · 목표가 입력칸 클릭은 제외(`closest('button, input, select, form, a')`). 데이터는 패널의 `quote.stats`(날짜별 평균가)만 — API를 더 부르지 않고, 패널 `draw()`가 `updateMarketModal()`로 함께 바꾼다(바뀐 게 없으면 그대로 — 말풍선 · 포커스 유지). 그래프는 칸의 실제 너비로 SVG를 그리고(viewBox = 픽셀, `ResizeObserver`로 다시), y 눈금은 `niceTicks()`(1 · 2 · 5 × 10ⁿ), x 날짜는 겹치지 않게 건너뛰고 마지막 날은 꼭. 커서는 그림 칸 전체를 덮는 `.mm-hit`이 받아 가장 가까운 날짜로 — 말풍선(`.mm-tip`)은 커서 옆에 날짜(`formatDateLabel`) → 골드 순, 오른쪽이 모자라면 왼쪽. 키보드는 ←/→ · Home · End. 숫자 글자 `formatGold()` · `rateLabel()`은 `lib/market.js`(패널 · 모달 공통).
- 목표가 알림은 **서비스 워커만** 보낸다: 30분 알람 `market-refresh` 또는 새 탭의 `loa-market-targets` 메시지 → `takeReachedTargets()`. 같은 목표로는 한 번만(`notifiedFor`), 목표가를 바꾸면 다시 알림. 옵션 `settings.marketAlert`로 끈다. 바탕화면 알림과 함께 `settings.pageBanner`가 켜져 있으면 보고 있는 탭에 `{ type: 'loa-banner', kind: 'market', side: 현재 최저가 }` 배너도 보낸다 — `content/banner.js`가 일정 카드 밑에 놓고 카운트다운 대신 `side`, X 또는 30초(`MARKET_SHOW_MS`) 뒤 사라짐 (사용자 결정, 2026-12-08).
- 오름 · 내림 색은 `--mk-rise` · `--mk-fall` (오름 빨강 · 내림 파랑으로 확정, 사용자 결정 2026-12-08).

## 경매장 검색 (prd.md F17)
- API는 `lib/loa-api.js`의 `getAuctionOptions()` · `searchAuctionItems(query, page)`(`toAuctionBody()`가 조건 → 본문). 지금 매물만 오고 날짜별 기록이 없어 그래프는 없다.
- 관심 조건 · 가장 싼 즉시 구매가 캐시 · 목표가는 `lib/auction.js`만 (`KEYS.AUCTION_WATCH` · `KEYS.CACHE_AUCTION` · `KEYS.CACHE_AUCTION_OPTIONS`). 전체 분류는 `searchAny()`가 분류 없이 한 번 → HTTP 400이면 큰 분류마다 같은 페이지를 받아 합쳐 정렬(`anyCategoryOk`로 기억, 사용자 결정 2026-12-11). 조건은 `cleanQuery()`로 빈 값을 빼 저장하고 같은 조건은 `queryKey()`로 비교, 이름은 `queryLabel()`. 품목 이름은 띄어쓰기를 무시한다 — 서버는 그대로 비교하므로 `searchByName()`이 결과가 0개일 때만 `findSpelling()`(이름 앞부분이 어디까지 맞는지 좁혀 가며 끊기는 자리에 띄어쓰기를 넣어 봄, 최대 30회 호출)으로 서버의 띄어쓰기를 알아내 그 이름으로 다시 찾는다(매물 수 · 페이지 · 정렬은 서버 값 그대로). 알아낸 것은 `spellings`(메모리)와 관심 조건 캐시의 `spelling`에 남겨 다시 찾지 않는다 (사용자 결정, 2026-12-13). 최대 10개, 순서대로 하나씩(조건 하나에 1회).
- 화면은 `newtab/auction-view.js`(패널, 거래소와 같은 `.mk-row` 줄) · `newtab/auction-modal.js`(`#auction-modal`, 거래소 모달의 `.mm-*` 액자 · 머리 · 별 · 새로고침을 그대로). 저장은 모달이 직접 하지 않고 패널의 `modalActions`로만. 별 · 금액 알림의 조건은 `state.query`가 아니라 `starQuery()` — 매물을 눌러 고르면(`state.picked`, `.am-item.picked`, 새로 찾으면 풀림) 그 이름, 검색어가 있고 결과 이름이 하나면(`knownName()`, 여러 페이지면 `onlyName()`이 그 이름으로 한 번 더 찾아 매물 수가 같은지 확인) 그 풀네임, 이름이 여러 개인데 고르지 않았으면 저장 대신 `#auction-toast`(모달 안 — top layer에 가려지지 않게). 검색어 없는 조건은 그대로 저장 (사용자 결정, 2026-12-13). 체험 모드는 `lib/demo.js`의 `createDemoAuctionStore()`(샘플 옵션 · 매물 30개, 저장 · 알림 없음).
- 목표가 알림은 서비스 워커만 — 거래소와 같은 30분 알람 `market-refresh`에서 `refreshAuction()` → `takeReachedAuctionTargets()`, 새 탭은 `loa-auction-targets` 메시지. 설정은 거래소와 같은 `settings.marketAlert` · `pageBanner`.
- 위젯 버튼 순서 (사용자 결정, 2026-12-11): 위 `#quick` = 원정대 숙제 · 오늘의 일정 · 거래소 시세 · 경매장 검색, 이번 주 밸패 버튼은 검색창 밑 `.below-search-row` 맨 왼쪽(날씨 왼쪽). `panels.js`의 바깥 클릭은 `.quick` 밖 위젯 버튼(`.quick-btn[data-panel]`)도 안쪽으로 본다.

## content script (일정 배너)
- 클래스 이름에 `loa-` 접두사를 붙이고, 가능하면 Shadow DOM 안에 그린다.
- 페이지의 기존 요소를 지우거나 옮기지 않는다. 배너만 추가하고, 닫으면 완전히 제거한다.
- 배너는 일정(`종류|시작 시각`)마다 카드 한 장. 겹치면 쌓고, 같은 일정이 다시 오면 그 카드만 바꾼다. 마지막 카드가 닫히면 상자까지 지운다.

## 커밋 메시지
`feat:` / `fix:` / `style:` / `docs:` / `refactor:` + 한국어 내용. 예: `fix: 주간 초기화가 두 번 실행되던 문제 수정`
