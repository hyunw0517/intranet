# FE-17 사용자·관리자 대시보드, 감사 로그 조회

> 작성일: 2026-11-18

## 1. 화면

| 경로 | 화면 | 내용 |
|---|---|---|
| `/` | 사용자 대시보드 | 인사 영역(날짜·이름·급한 일 요약·바로가기), 요약 카드(결재 대기·진행 중·임시저장·남은 연차), 내 할 일, 일정, 최근 공지 |
| `/admin` | 관리자 대시보드 | 회원 현황, 월별 매출·지출, 거래처별 매출 순위(최근 12개월 합계), 오늘 예약, 최근 관리 활동 |
| `/admin/audit` | 감사 로그 | 기간·행동·대상·작업자 필터, 상세(IP·접속 환경·변경 내용은 슈퍼관리자만), "더 보기" |

### 사용자 대시보드 배치

```text
인사 영역        날짜 · "안녕하세요, 이름님" · "결재 대기 N건 · 기한이 지난 과제 N건"(0건은 생략) · [휴가 신청] [결재 작성]
요약 카드        결재 대기(1건 이상일 때만 강조) · 진행 중인 내 문서 · 임시저장 · 남은 연차(남은 비율 막대)
본문 2열         왼쪽 넓게: 내 할 일   /   오른쪽 좁게: 일정, 최근 공지 (모바일은 세로)
```

- 요약 카드는 켜진 애드온 것만 그리고, 카드 수에 맞춰 열 수를 바꾼다. 과제 관리가 꺼지면 왼쪽 자리에 일정 카드가 온다.
- **내 할 일**: [전체]·[기한 초과]·[진행] 탭. 지난 마감은 `N일 지남`(빨강), 남은 마감은 `MM.DD · D-N`. 오늘 마감은 기한 초과가 아니다(`D-Day`). 완료 체크 기능이 없으므로 체크 모양 아이콘은 두지 않고 상태는 배지로만 보인다.
- **일정**: [주간]·[월간] 탭. 주간은 일~토 7칸(일정이 있는 날은 점)과 고른 날의 일정, 이전·다음 주 이동, [오늘]. 일정이 없으면 "다음 일정은 MM.DD (요일)입니다."를 보여 준다. 월간 달력에서 날짜를 누르면 주간 탭의 그 날짜로 돌아온다. 주간·월간 모두 월 달력과 같은 색 규칙(토요일 파랑, 일요일·공휴일 빨강)이고, 고른 날의 공휴일 이름은 "공휴일 · 이름" 줄로도 보인다. 주간에서 오늘은 요일 색과 겹치지 않게 테두리로 표시한다. 휴가자 조회만 실패하면 일정은 그대로 두고 휴가 줄에서만 [다시 시도]를 보인다.
- 내 예약은 기간 안에서 최대 100건(API 상한)만 받는다. 넘으면 뒤쪽 예약은 점·다음 일정 계산에서 빠진다(한 사람이 두 달에 100건을 넘길 일은 없다고 보고 두었다).
- **최근 공지**: 상단 고정 글은 "필독" 배지. 공지가 한 게시판에서만 왔으면 "공지사항 →"이 그 게시판으로 간다.
- 사이드바 [전자결재] 옆에 결재 대기 건수 배지(0건이면 숨김, 사이드바를 아이콘 모드로 접으면 숨김). 대시보드 카드와 같은 queryKey라 요청은 한 번이다.
- 위젯마다 로딩 중 skeleton, 빈 상태 문구, 오류 시 [다시 시도]를 따로 보여 준다. 요약 카드는 실패하면 링크 대신 "불러오지 못했습니다 · 다시 시도"를 보인다.
- 날짜·연도는 모두 KST 기준이다(연차 연도 포함). 화면을 연 채 자정을 넘기면 새로고침해야 "오늘"이 바뀐다.
- 꺼진 애드온의 카드는 만들지 않는다. 컴포넌트가 마운트되지 않으므로 그 API도 호출하지 않는다.
- 관리자 카드는 그 기능을 가진 관리자에게만 보인다.

| 관리자 카드 | 필요한 기능 |
|---|---|
| 회원 현황 | `USERS` |
| 매출·지출 그래프 | `PROJECTS` + 애드온 `projects` |
| 오늘 예약 | `RESERVATIONS` + 애드온 `reservations` |
| 최근 관리 활동, 감사 로그 화면 | `AUDIT` |

## 2. 구조

| 파일 | 역할 |
|---|---|
| `src/features/dashboard/components/user-dashboard.tsx` | 사용자 대시보드 배치 (켜진 애드온에 따라 위젯 결정) |
| `src/features/dashboard/components/dashboard-greeting.tsx` | 인사 영역, 급한 일 요약, 바로가기 버튼 |
| `src/features/dashboard/components/summary-cards.tsx` | 요약 카드 (결재 3개 + 남은 연차) |
| `src/features/dashboard/components/my-tasks-card.tsx` | 내 할 일 (탭별 개수는 화면에서 셈), 기한 초과 판정 `isOverdue` |
| `src/features/dashboard/components/week-schedule-card.tsx` | 일정 카드 (주간 7칸 + 고른 날 일정, 월간 탭) |
| `src/features/dashboard/components/recent-notices-card.tsx` | 최근 공지 |
| `src/features/approval/components/approval-pending-badge.tsx` | 사이드바 결재 대기 건수 배지 |
| `src/features/dashboard/components/admin-dashboard.tsx` | 관리자 대시보드 카드 |
| `src/features/dashboard/components/schedule-calendar.tsx` | 일정 카드의 월 달력 (일자만 표시, 토요일 파란색·일요일과 공휴일 빨간색) |
| `src/hooks/use-holidays.ts` | 달력에 보이는 연도의 공휴일 조회 (대시보드 달력·게시판 캘린더 공용) |
| `src/features/dashboard/components/dashboard-card.tsx` | 카드 틀, 숫자 칸, 카드 안의 로딩·오류·빈 목록 |
| `src/features/dashboard/hooks/use-dashboard.ts` | 대시보드 전용 조회 훅과 queryKey, 오늘(KST)·기간 범위와 날짜 계산 |
| `src/features/admin/components/audit/audit-log-view.tsx` | 감사 로그 필터·목록·상세 |
| `src/services/api/audit-logs.ts` | `GET /common/audit-logs` |
| `src/types/audit.ts` | 감사 로그 타입, 행동·대상 이름 |

## 3. 새 백엔드 API

| 메서드 | 경로 | 권한 | 설명 |
|---|---|---|---|
| GET | `/common/audit-logs` | `AUDIT` | 감사 로그 목록. 최신순 커서, 꺼진 애드온의 대상은 제외. `ipAddress`·`userAgent`·`detail`은 SUPER_ADMIN 응답에만 있다 |
| GET | `/users/stats` | `USERS` | 가입 승인 대기, 재직, 비활성, 로그인 잠금 건수 |
| GET | `/boards/recent-notices` | USER 이상 | 읽을 수 있는 공지 게시판의 최신 글 5건. 비밀글 제외, 작성자 미포함 |
| GET | `/common/holidays?year=` | USER 이상 | 그해 공휴일. 대시보드 달력과 게시판 캘린더가 함께 사용 |

### 공휴일 연동

한국천문연구원 특일 정보 API(`getRestDeInfo`, XML)를 서버에서 호출한다. 키는 `backend/.env`의 `HOLIDAY_API_KEY`다.

| 항목 | 동작 |
|---|---|
| 캐시 | 연도별 서버 메모리, 성공 24시간 |
| 실패 | 이전 결과 또는 빈 목록을 주고 10분 뒤 재시도. 달력은 공휴일 색만 빠진다 |
| 조회 범위 | 올해 앞뒤 2년. 밖의 연도는 외부 호출 없이 빈 목록 |
| 동시 요청 | 같은 연도는 외부 호출 1번으로 합친다 |
| 화면 표시 | 두 달력 모두 날짜 숫자만 빨간색으로 표시한다. 이름은 날짜에 마우스를 올리면 보인다 |

## 4. 요청 흐름

```text
page.tsx (Server) → UserDashboard / AdminDashboard (Client)
  → useEnabledAddons + hasAdminPermission으로 카드 결정
  → 카드마다 자기 훅 호출 → services/api → NestJS
```

사용자 대시보드의 `page.tsx`는 `UserDashboard`만 그리는 Server Component다(제목은 인사 영역이 대신한다). 이름은 로그인 정보(브라우저 메모리), 카드 구성은 켜진 애드온에 따라 달라서 Client Component에서 정한다.

## 5. 설계 포인트
- **집계 API 하나가 아니라 카드별 호출을 고른 이유**: 핵심 모듈은 애드온을 import할 수 없다. 카드별로 호출하면 이 규칙을 지키고, 카드 하나가 실패해도 나머지는 보인다. 대신 요청 수가 늘어난다.
- **감사 로그를 커서 페이지네이션으로 조회하는 이유**: 계속 쌓이는 테이블이라 전체 건수 계산과 큰 OFFSET을 피한다. 기본키가 시간순으로 늘어나므로 `id DESC`가 곧 최신순이다.
- **꺼진 애드온 로그 제외에서 NULL을 따로 처리하는 이유**: SQL의 `NOT IN`은 NULL 행을 결과에서 빼므로 `targetType IS NULL` 조건을 함께 둔다.
- **공휴일 API를 서버에서 호출하는 이유**: 키를 브라우저에 노출하지 않고, 캐시로 접속자 수와 관계없이 외부 호출 수를 일정하게 유지해 일일 한도(10,000건)를 지킨다. 외부 장애가 나도 달력은 공휴일 색만 빠지고 동작한다.
- **기한 초과·상태별 개수를 화면에서 세는 이유**: `GET /projects/my-tasks`가 담당 미완료 과제를 개수 제한 없이 모두 준다. 한 사람의 미완료 과제는 많지 않으므로 집계 API를 따로 만들지 않았다. 인사 영역 요약과 카드가 같은 queryKey라 요청은 한 번이다.
- **일정을 주 시작일부터 62일 받는 이유**: 통합 캘린더 API의 최대 조회 기간이 62일이다. 한 번 받아 주간 점과 "다음 일정"을 함께 구하므로 다음 일정용 API를 새로 만들지 않았다. 62일 안에 일정이 없으면 다음 일정 문장을 생략한다.
- **대상과 애드온 대응표를 `Record<AuditTargetType, ...>`로 선언한 이유**: enum에 값이 추가됐는데 대응표를 채우지 않으면 컴파일 오류가 난다.
