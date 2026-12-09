// Google 앱 창(prd.md F16)에 보여 줄 앱 목록과 처음 "내 즐겨찾기".
// id는 한 번 정하면 바꾸지 않는다 — 저장된 즐겨찾기 순서가 id로 연결되어 있다.
// 아이콘은 크롬이 저장한 사이트 아이콘(_favicon)으로 그리므로 여기에는 주소만 둔다.

export const GOOGLE_APPS = [
  { id: 'account', name: '계정', url: 'https://myaccount.google.com/' },
  { id: 'drive', name: '드라이브', url: 'https://drive.google.com/' },
  { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com/' },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/' },
  { id: 'maps', name: '지도', url: 'https://maps.google.com/' },
  { id: 'search', name: '검색', url: 'https://www.google.com/' },
  { id: 'calendar', name: 'Calendar', url: 'https://calendar.google.com/' },
  { id: 'news', name: '뉴스', url: 'https://news.google.com/' },
  { id: 'photos', name: '사진', url: 'https://photos.google.com/' },
  { id: 'meet', name: 'Meet', url: 'https://meet.google.com/' },
  { id: 'translate', name: '번역', url: 'https://translate.google.com/' },
  { id: 'docs', name: '문서', url: 'https://docs.google.com/document/' },
  { id: 'sheets', name: '스프레드시트', url: 'https://docs.google.com/spreadsheets/' },
  { id: 'slides', name: '프레젠테이션', url: 'https://docs.google.com/presentation/' },
  { id: 'keep', name: 'Keep', url: 'https://keep.google.com/' },
  { id: 'contacts', name: '연락처', url: 'https://contacts.google.com/' },
  { id: 'play', name: 'Play', url: 'https://play.google.com/' },
  { id: 'chat', name: 'Chat', url: 'https://chat.google.com/' },
  { id: 'images', name: '이미지', url: 'https://images.google.com/' },
  { id: 'classroom', name: 'Classroom', url: 'https://classroom.google.com/' },
  { id: 'shopping', name: '쇼핑', url: 'https://shopping.google.com/' },
  { id: 'earth', name: 'Earth', url: 'https://earth.google.com/' },
];

/** 처음 "내 즐겨찾기" — 크롬 기본 새 탭과 같은 9개 */
export const DEFAULT_FAVORITE_APPS = ['account', 'drive', 'gmail', 'youtube', 'gemini', 'maps', 'search', 'calendar', 'news'];

/** 공유 버튼이 보내는 주소 · 계정 버튼이 여는 주소 */
export const GOOGLE_SHARE_URL = 'https://www.google.com/';
export const GOOGLE_ACCOUNT_URL = 'https://myaccount.google.com/';
