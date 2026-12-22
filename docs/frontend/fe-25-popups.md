# FE-25 대시보드 팝업

> 설계·규칙은 [features.md](../design/features.md) 9.1. 백엔드는 `common`의 `PopupsController`·`PopupsService`.

## 1. 화면

- **관리자 `/admin/popups`** (관리자 기능 `POPUPS`, 메뉴 "팝업 관리"): 목록(제목·기간·대상·상태, 최근 등록순 20개씩) → ⋯ 메뉴로 수정·삭제. 상태는 응답의 기간으로 화면에서 계산한다(예정 / 노출 중 / 종료).
- **새 팝업 `/admin/popups/new`, 수정 `/admin/popups/[id]`**: 제목, 기간(시작일시·종료일시, `datetime-local`, KST, 새 팝업은 지금부터 7일), 노출 대상(전체 / 부서 지정), 본문(게시글과 같은 Tiptap 에디터, 이미지 삽입 가능), 게시글 연결(선택, `link` - 팝업의 [자세히 보기] 버튼 주소).
  - 부서 지정: 부서 트리를 체크박스로 보여 주고, 상위 부서를 고르면 하위 부서는 "(○○에 포함)"으로 체크된 채 잠긴다. 상위를 고를 때 이미 고른 하위는 선택에서 빼서 저장한다(서버가 하위를 포함해 판단하므로 같은 뜻을 두 번 저장하지 않는다).
  - 저장 후 대상 부서가 삭제됐으면 목록에 "(삭제된 부서)", 수정 화면에 "저장하면 대상에서 빠집니다" 안내.
- **직원 대시보드 `/`**: 노출 중이고 내가 대상인 팝업을 하나씩 Dialog로 띄운다. 아래에 [자세히 보기](link가 있을 때), 왼쪽 "오늘 하루 보지 않기" 체크박스, 오른쪽 [닫기]. 체크한 채 닫으면(✕·Esc·자세히 보기 포함, 바깥 클릭으로는 닫히지 않는다) 그날은 다시 뜨지 않는다. 여러 개면 닫을 때마다 다음 팝업이 열린다. 관리자 대시보드에는 띄우지 않는다.

## 2. 파일

```text
services/api/popups.ts                         # /common/popups API 함수 + PopupInput
types/popup.ts                                 # 응답 타입, 상태 계산(popupStatus)
app/admin/popups/
├── layout.tsx                                 # AdminPermissionGate POPUPS
├── page.tsx                                   # 목록 + [새 팝업]
├── new/page.tsx
└── [id]/page.tsx                              # id 숫자 확인만 (조회는 클라이언트)
features/admin/
├── hooks/use-admin-popups.ts                  # adminPopupKeys, 목록·상세 조회, 변경 공용 훅
└── components/popups/
    ├── popup-list-view.tsx
    ├── popup-edit-view.tsx                    # 새 팝업·수정 화면
    ├── popup-form.tsx
    └── popup-department-field.tsx             # 대상 부서 체크박스 트리
features/dashboard/
├── hooks/use-dashboard.ts                     # useActivePopups (dashboardKeys.popups)
├── popup-dismiss.ts                           # 회원별 기록: 오늘 하루 보지 않기(localStorage)·닫기(메모리)
└── components/dashboard-popups.tsx            # 직원 대시보드 팝업
```

## 3. 백엔드 API

| 메서드 | 주소 | 권한 | 설명 |
|---|---|---|---|
| GET | `/common/popups/active` | USER 이상 | 지금 노출 중이고 내가 대상인 팝업 (최근에 시작한 것부터) |
| GET | `/common/popups?page=&take=` | `POPUPS` | 목록 (본문 없음, 대상 부서는 `deleted` 포함) |
| GET | `/common/popups/:id` | `POPUPS` | 상세 (본문 포함) |
| POST | `/common/popups` | `POPUPS` | 생성 |
| PATCH | `/common/popups/:id` | `POPUPS` | 수정 (보낸 필드만, 화면은 항상 전체를 보낸다) |
| DELETE | `/common/popups/:id` | `POPUPS` | 삭제 (본문 이미지도 함께) |

## 4. 요청 흐름

```text
대시보드 진입 → useActivePopups → GET /common/popups/active
             → readDismissedPopupIds(회원 id)로 오늘 숨긴 것·새로고침 전에 닫은 것 제외 → 첫 번째를 Dialog로
체크하고 닫기 → localStorage intranet.popup.hideToday.<회원 id> = { [팝업 id]: "KST 날짜" }
                (날짜가 바뀌면 다시 보임, 지난 기록은 읽을 때 정리)
그냥 닫기     → 모듈 변수 Map<회원 id, Set<팝업 id>>
                (메뉴를 오가도 다시 뜨지 않고, 새로고침·새 탭이면 다시 뜸)
```

## 5. 설계 포인트

- **"닫기"는 메모리에 기록**: 기록하지 않으면(`useState`만) 메뉴를 오가다 대시보드로 돌아올 때마다 다시 뜨고, sessionStorage에 두면 새로고침해도 뜨지 않는다. Next.js 화면 이동은 페이지를 새로 받지 않아 모듈 변수가 새로고침 전까지 남는다.
- **회원별 기록**: 로그아웃은 페이지를 새로 불러오지 않아, 나누지 않으면 같은 탭·같은 브라우저의 다음 사용자에게 앞사람의 닫기·오늘 하루 기록이 적용된다(공용 PC). 계정이 바뀌면 컴포넌트 `key`(회원 id)로 기록을 다시 읽는다.
- **체크박스 + [닫기]**: 누르는 버튼을 하나로 두어 실수로 하루 숨기는 일을 줄였다. 첫 포커스는 [닫기].
- **창 포커스로 다시 조회하지 않음**: 다른 창을 보다 돌아올 때 새 팝업이 갑자기 뜨지 않게 `refetchOnWindowFocus: false`(5분 캐시). 관리자 화면에서 생성·수정·삭제가 성공하면 이 캐시(`dashboardKeys.popups()`)도 무효화한다.
- **저장소를 첫 렌더에서 읽음**: 대시보드 본문은 애드온 목록을 받은 뒤 브라우저에서만 그려져 서버 렌더와 어긋나지 않는다. 사생활 보호 모드처럼 저장소를 못 쓰면 기록 없이 매번 보인다.
- **link는 화면과 서버가 같은 규칙**(`POPUP_LINK_REGEX`): `/`로 시작하는 사이트 안 주소만. `//`·`/\`로 시작하거나 공백·제어 문자가 있으면 막는다(브라우저가 탭을 지워 `/\t/evil.com`이 `//evil.com`이 된다).
- **본문 이미지**: 에디터가 올린 이미지를 서버가 `POPUP_IMAGE`로 연결한다(게시글과 같은 `findUsableImages`·`syncTargetFiles`). 화면은 따로 보내지 않는다.
