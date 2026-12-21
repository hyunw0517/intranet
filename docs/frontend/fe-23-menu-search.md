# FE-23 헤더 메뉴 검색

> 이슈 #69. 백엔드 변경 없음(사이드바가 쓰는 메뉴 데이터를 그대로 쓴다).

## 1. 화면

- 헤더 오른쪽에 [메뉴 검색 `Ctrl K`] 버튼(Mac은 `⌘K`), 좁은 화면(`md` 미만)은 돋보기 아이콘만. 직원 화면·관리자 화면 모두.
- `Ctrl K` / `Cmd K`로 열고 닫고, Esc로 닫는다. 열면 입력창에 바로 포커스가 간다.
- 검색어가 없으면 전체 메뉴(사이드바와 같은 순서: 업무 → 게시판 → 개인), 있으면 메뉴 이름이나 위치(그룹·카테고리 이름)에 포함되는 메뉴. 공백·대소문자는 무시한다("시설예약" → "시설 예약").
- 위·아래 방향키로 고르고(끝에서 처음으로 돌아감) Enter로 이동, 마우스 클릭도 된다.

## 2. 파일

```text
components/layout/
├── menu-search.tsx        # 버튼 + 단축키 + Dialog, 검색 대상 목록(useMenuEntries), 결과 목록
├── use-visible-nav.ts     # 지금 사용자에게 보이는 고정 메뉴 (사이드바와 공용)
├── app-sidebar.tsx        # useVisibleNav 사용으로 변경
└── app-header.tsx         # MenuSearch 추가
features/board/
├── components/board-nav-group.tsx   # BOARD_ICON export (검색 결과 아이콘)
└── hooks/use-board-navigation.ts    # enabled 인자 (관리자 화면에서 요청하지 않게)
```

## 3. 검색 대상

| 화면 | 대상 |
|---|---|
| 직원 | 고정 메뉴(업무·개인) + 읽을 수 있는 게시판(카테고리는 빼고 위치로만 표시) |
| 관리자 | 관리자 메뉴 |

- 고정 메뉴는 사이드바와 같은 필터(역할 → 애드온 → 관리자 기능)를 거친 결과다. 필터를 `useVisibleNav` 하나로 모아, 사이드바에 없는 메뉴가 검색에만 나오는 일이 생기지 않게 했다.
- 게시판은 사이드바와 같은 queryKey(`boardKeys.navigation()`)라 직원 화면에서는 추가 요청이 없다. 서버가 읽기 권한으로 거른 목록이다.

## 4. 설계 포인트

- **새 라이브러리 없이 Dialog + input**: 메뉴 수십 개를 거르는 정도라 `cmdk`를 들이지 않았다(이슈 조건).
- **접근성**: 입력창은 `role="combobox"` + `aria-activedescendant`, 결과는 `role="listbox"`·`option`. 포커스는 입력창에 둔 채 방향키로 고른 항목을 스크린 리더에 알린다. 항목을 눌러도 포커스가 입력창을 떠나지 않게 `mousedown` 기본 동작을 막는다.
- **단축키는 키 위치(`e.code === "KeyK"`)로 판단**: 한글 입력 상태에서는 `e.key`가 `"ㅏ"`가 되기 때문이다. 한글 조합 중(`isComposing`) Enter는 글자 확정이라 이동하지 않는다.
- **다른 창이 열려 있으면 단축키를 무시**: 글·과제 수정 창 위에 메뉴 검색이 겹쳐 열리지 않게, 메뉴 검색이 아닌 모달(`data-slot`이 `dialog-content`·`alert-dialog-content`·`sheet-content`)이 열려 있으면 열지 않는다(메뉴 검색 창에는 `data-menu-search`). `role="dialog"`로 찾지 않는 이유는 팝오버(알림 등)도 그 role을 써서, 알림을 연 채로는 단축키가 막히기 때문이다.
- **단축키 표시는 `useSyncExternalStore`**: 서버 렌더링과 첫 렌더는 `Ctrl K`, 브라우저에서 Mac이면 `⌘K`로 바꿔 hydration 불일치를 막는다.
- **열 때마다 패널을 새로 마운트**: 닫았다 열면 검색어·선택이 초기화된다(effect로 상태를 되돌리지 않음).
- 게시글 검색(`/search`)은 메뉴 검색으로 바꾸면서 지웠다. 경위는 [devlog](../devlog/2026-12-21.md).
