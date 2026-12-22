// 대시보드 팝업을 다시 띄우지 않을 기록 (서버는 모른다). 공용 PC를 고려해 회원별로 나눈다.
// - 오늘 하루 보지 않기: localStorage에 회원별로 팝업 id → KST 날짜. 날짜가 바뀌면 다시 보인다.
// - 닫기: 메모리(모듈 변수). 메뉴를 오가다 대시보드로 돌아와도 다시 뜨지 않고, 새로고침하면 비워져 다시 뜬다.
// 로그아웃은 페이지를 새로 불러오지 않으므로, 회원별로 나누지 않으면 같은 탭의 다음 사용자에게 앞사람 기록이 적용된다.
// 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)이면 "오늘 하루" 기록 없이 매번 보인다.

const hideTodayKey = (userId: number) => `intranet.popup.hideToday.${userId}`;

// 회원 id → 닫은 팝업 id (값을 넣는 곳은 브라우저 클릭뿐이라 서버 렌더링에서는 늘 비어 있다)
const closedByUser = new Map<number, Set<number>>();

const kstToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

function readHidden(userId: number): Record<string, string> {
  try {
    const raw = localStorage.getItem(hideTodayKey(userId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeHidden(userId: number, value: Record<string, string>) {
  try {
    localStorage.setItem(hideTodayKey(userId), JSON.stringify(value));
  } catch {
    // 저장 실패는 무시한다 (다음에 다시 보일 뿐)
  }
}

// 지금 띄우지 않을 팝업 id. 지난 날짜의 "오늘 하루 보지 않기" 기록은 여기서 정리한다.
export function readDismissedPopupIds(userId: number): Set<number> {
  if (typeof window === "undefined") return new Set();

  const today = kstToday();
  const hidden = readHidden(userId);
  const current = Object.fromEntries(Object.entries(hidden).filter(([, date]) => date === today));
  if (Object.keys(current).length !== Object.keys(hidden).length) writeHidden(userId, current);

  return new Set([...Object.keys(current).map(Number), ...(closedByUser.get(userId) ?? [])]);
}

export function hidePopupToday(userId: number, popupId: number) {
  writeHidden(userId, { ...readHidden(userId), [popupId]: kstToday() });
}

export function closePopupUntilReload(userId: number, popupId: number) {
  const closed = closedByUser.get(userId) ?? new Set<number>();
  closed.add(popupId);
  closedByUser.set(userId, closed);
}
