# 기업 인트라넷 (Intranet)

> 게시판·시설 예약·전자결재·휴가·채팅·과제 관리를 갖춘 기업 인트라넷 웹 시스템
> NestJS + Next.js + PostgreSQL + Prisma, AWS EC2에 Docker Compose로 배포

## 데모

- **서비스 주소**: https://intranet.hyunwlab.com
- **체험 계정**: 사번 `202611001` ~ `202611200`, 비밀번호는 `[사번]!@#$` (예: `202611070` / `202611070!@#$`)

  | 사번 | 소속 · 직급 | 관리 기능 |
  |---|---|---|
  | `202611002` | 대표이사 | 모든 관리 기능 |
  | `202611006` | 경영지원본부장 | 회원 · 조직 · 연차 |
  | `202611013` | 총무팀장 | 게시판 · 시설 · 예약 |
  | `202611018` | 사업기획팀장 | 과제 관리 |
  | `202611054` | 영업팀 과장 | 없음 (일반 사용자) |
  | `202611053` | 인사팀 대리 | 없음 (일반 사용자) |
  | `202611070` | 개발1팀 주임 (프로젝트 참여) | 없음 (일반 사용자) |

  - 데모 데이터는 **매일 새벽 4시(KST)에 초기화**됩니다. 글 작성 · 결재 · 회원 관리 등 자유롭게 써 보셔도 됩니다.
  - 일부 계정은 가입 승인 전 · 휴직 · 퇴사 상태라 로그인되지 않습니다(관리자 화면에서 확인할 수 있습니다).
  - 감사 로그의 IP · 변경 내용은 슈퍼관리자만 볼 수 있어, 체험 계정으로는 요약만 보입니다.
- **API 문서 (Swagger)**: https://intranet.hyunwlab.com/api/docs (Basic 인증으로 보호합니다. 계정은 지원 서류에 적었습니다)

- **포트폴리오 (Notion)**: https://thoracic-sign-2d6.notion.site/3faf2fb1bc4080cbba45e591d9c1bdf9 (의사결정 · 트러블슈팅 · ERD)

<!-- TODO: 시연 영상 -->

<!-- TODO: 메인 화면 스크린샷 -->

---

## 프로젝트 소개

PHP 백엔드 개발 경험을 바탕으로 **TypeScript 풀스택**(NestJS · Next.js)으로 만든 사내 인트라넷입니다.

목표는 기능 개수가 아니라 다음 세 가지입니다.

- **설명할 수 있는 구조**: 모듈 경계, 의존 방향, 권한 검사 위치를 문서로 남기고 그대로 구현
- **실제로 동작하는 기능**: 동시 요청(중복 예약, 동시 승인)을 e2e 테스트로 확인
- **배포 가능한 결과물**: AWS EC2에 Docker Compose로 운영, 파일은 S3, HTTPS(Let's Encrypt)

| 항목 | 내용 |
|---|---|
| 기간 | 2026.10 ~ 2026.12 |
| 인원 | 1인 개발 |

### 개발 방식

- **직접 구현**: 인증 · 회원 · 조직 · 게시판 등 핵심 모듈의 기본 구조 (2026.10)
- **설계 후 AI 도구로 구현**: 애드온(시설 예약 · 전자결재 · 휴가 · 채팅 · 과제 관리), 핵심 보강(파일 · 알림 · 감사 로그 · 관리자 권한), 프론트엔드
  - 요구사항 · DB 스키마 · API 계약 · 동시성 처리 방식은 직접 정하고, 구현된 코드는 검토 · 수정 후 e2e 테스트로 검증

---

## 기술 스택

| 구분 | 기술 |
|---|---|
| Backend | NestJS 11, TypeScript, Prisma 7, Socket.IO, class-validator, sanitize-html, sharp |
| Frontend | Next.js 16 (App Router), React 19, TanStack Query, Tailwind CSS 4, shadcn/ui, Tiptap |
| Database | PostgreSQL 18 |
| Test | Jest, Supertest (e2e는 별도 테스트 DB) |
| Infra | Docker / Docker Compose, Nginx, AWS EC2 (t4g.medium, arm64), AWS S3, GHCR, Let's Encrypt |

### 주요 라이브러리

| 라이브러리 | 구분 | 하는 일 |
|---|---|---|
| Swagger (`@nestjs/swagger`) | Backend | API 문서(`/api/docs`). 라우트마다 한국어 설명, 필요한 권한은 데코레이터를 읽어 자동 표시 |
| class-validator | Backend | 요청 DTO 입력값 검증 (필수값 · 형식 · 길이 · 범위) |
| sharp | Backend | 업로드 이미지 썸네일. 휴대폰 사진 회전 정보 반영, 작은 이미지는 키우지 않고 webp로 변환 |
| sanitize-html | Backend | 에디터 본문 HTML을 저장 전에 허용 태그만 남기도록 정제(XSS 방지). 영상은 YouTube · Vimeo iframe만 허용 |
| Tiptap | Frontend | 본문 에디터. 게시글 · 결재 문서 · 프로젝트 · 과제 작성 화면에서 공용 컴포넌트 하나로 사용 |
| shadcn/ui (Radix UI) | Frontend | 공통 UI 컴포넌트 (다이얼로그, 셀렉트, 사이드바, 탭, 툴팁 등) |
| Recharts | Frontend | 과제 관리 차트 (월별 금액, 예산 대비 지출, 거래처별 금액 상위) |
| dnd-kit | Frontend | 드래그 정렬 (관리자 화면의 게시판 · 부서 · 직급 · 시설 순서, 과제 칸반 보드) |
| Jest + Supertest | Test | 단위 테스트와 e2e 테스트 (테스트 전용 DB `intranet_test`에서 실제 API 호출) |

---

## 주요 기능

### 핵심 기능

| 기능 | 설명 |
|---|---|
| 회원 · 인증 | 가입 후 관리자 승인, Access Token(메모리) + Refresh Token(HttpOnly 쿠키), 기기별 로그인 세션 관리, 로그인 실패 단계 잠금 |
| 조직 | 부서(트리) · 직급 · 직책, 겸직(소속 여러 개), 드래그 정렬 |
| 관리자 | 슈퍼관리자가 관리자별 기능(회원 · 조직 · 게시판 · 시설 · 예약 · 결재라인 · 연차 · 과제 관리 · 감사 로그) 지정, 회원 승인 · 권한 · 상태 변경(단건 · 일괄), 비밀번호 초기화, 잠금 해제 |
| 게시판 | 일반 · 공지 · 캘린더 · 앨범 게시판, 부서 · 직급 · 직책 조건의 게시판 권한, Tiptap 에디터, 첨부파일, 댓글 트리 |
| 알림 · 감사 로그 | 결재 요청 · 예약 변경 등 알림, 모든 데이터 변경 이력(감사 로그) |

### 애드온 (배포 설정으로 켜고 끔)

| 기능 | 설명 |
|---|---|
| 시설 예약 | 회의실 · 차량 · 장비 예약, 시간표(하루 · 주간), 반복 예약, 분류별 운영 시간 · 예약 단위 |
| 전자결재 | 결재라인(순차 + 병렬 단계), 임시저장 · 상신 · 회수 · 반려 · 다시 기안, 결재함 6종 |
| 휴가 | 결재의 옵션. 연차 · 병가 · 공가를 종일 · 반차 · 반반차로 신청(전자결재 문서 유형 "휴가"로 상신), 남은 연차(결재 중 포함) · 신청 이력, 근속 기준 연차 자동 계산(매월 재계산) + 관리자 조정(매년 · 영구), 캘린더 게시판에 승인된 휴가자 표시 |
| 채팅 | 1:1 · 그룹 채팅방(초대 · 내보내기 · 방장 위임 · 방 이름), Socket.IO 실시간 받기, 메시지별 안 읽은 사람 수 · 방별 안 읽은 수 배지, 메시지 수정 · 삭제(5분 이내, 수정 이력 보관), 파일 · 이미지 묶음 전송(비공개 미리보기) · 파일 보관함, 페이지를 옮겨도 유지되는 떠 있는 창 |
| 과제 관리 | 프로젝트(책임자 · 참여자, 발주처 · 협력사), 과제 칸반 · 진척도(완료 과제 비율), 견적서(버전 · 견적번호 · 인쇄 화면, 결재가 켜져 있으면 결재로 확정), 매출(분할 청구 · 부분 수금 · 세금계산서 첨부), 예산(비용 항목별 예산 · 지출 · 예산 대비 그래프), 관리자 전사 통계 |

<!-- TODO: 기능별 GIF 또는 스크린샷 -->

---

## 아키텍처

### 운영 배포 구조

```mermaid
flowchart LR
    U[사용자] -->|HTTPS 443| N[Nginx]

    subgraph EC2["AWS EC2 (Docker Compose)"]
        N -->|/| F[intranet-frontend<br/>Next.js :3000]
        N -->|/api| B[intranet-backend<br/>NestJS :3100]
        N -->|/api/socket.io<br/>WebSocket| B
        F -->|/api rewrite| B
        B -->|5432| P[(intranet-db<br/>PostgreSQL 18 · intranet)]
    end

    B -->|첨부 · 이미지| S3[(AWS S3)]
```

- 외부에는 Nginx(80/443)만 노출하고, 애플리케이션은 Docker 내부 네트워크로만 접근합니다. 보안 그룹은 22 / 80 / 443만 엽니다.
- Frontend와 Backend는 **별도 컨테이너**로 운영해 빌드 · 재배포 · 로그 · 장애 범위를 분리했습니다.
- HTTPS는 Nginx에서 처리합니다(Let's Encrypt, 자동 갱신). HTTP로 들어오면 HTTPS로 이동합니다.
- 배포는 PC에서 arm64 이미지를 빌드해 GHCR에 올리고, 서버에서 `deploy.sh <태그>` 한 줄로 그 태그의 설정 파일과 이미지를 받아 교체합니다. 서버에서는 빌드하지 않습니다.
- 데모 DB는 매일 새벽 기준 덤프로 복원합니다(한 트랜잭션, 실패하면 롤백).
- DB는 같은 EC2의 PostgreSQL 컨테이너에 두고 포트를 외부에 열지 않습니다. 데모 데이터는 매일 초기화해 지킬 데이터가 적어, 비용 때문에 RDS 대신 이렇게 두었습니다. 프로젝트 규모가 커지거나 실제 데이터를 받으면 RDS로 옮깁니다(앱은 접속 주소만 바뀝니다). 로컬 개발 DB는 아래처럼 별도 `infra-db`로 관리합니다.

### DB 인프라 분리

DB는 애플리케이션 저장소와 분리해, 별도 `infra-db`(docker-compose)에서 기존 SNS 프로젝트와 같이 씁니다.

```text
infra-db
├── postgres17  → sns
└── postgres18  → intranet, intranet_test (e2e 전용)
```

- PostgreSQL 메이저 버전이 달라 버전별 컨테이너로 나누고, DB마다 전용 계정만 접속하게 격리했습니다. 포트는 `127.0.0.1`에만 바인딩합니다.

### 백엔드 모듈 구조: 핵심 + 애드온

```mermaid
flowchart TB
    subgraph Core["핵심 (항상 켜짐)"]
        auth & users & organization & boards
        common["common<br/>(파일 · 알림 · 감사 로그)"]
    end

    subgraph Addons["애드온 (ADDONS 환경변수)"]
        reservations
        approvals
        leaves["leaves<br/>(결재의 옵션)"]
        chats
        projects["projects<br/>(과제 · 견적 · 매출 · 예산)"]
        projectsApproval["projects-approval<br/>(결재 연결, 둘 다 켜졌을 때만)"]
    end

    reservations --> common
    approvals --> common
    chats --> common
    projects --> common
    leaves -->|처리기 등록| approvals
    projectsApproval --> projects
    projectsApproval -->|견적서 처리기 등록| approvals
```

- `backend/.env`의 `ADDONS=reservations,approvals,leaves,chats,projects`로 애드온 모듈을 등록할지 정합니다. 꺼진 애드온은 **API 자체가 없고(404)**, 프론트는 `GET /common/addons` 응답으로 메뉴를 숨깁니다.
- **의존 방향**: 애드온 → 핵심은 허용, 핵심 → 애드온은 금지. 결재 본체는 휴가 모듈을 import하지 않고, 휴가가 결재에 **문서 유형별 처리기**를 등록합니다.
- 과제 관리도 결재를 import하지 않습니다. 견적서 결재 연동은 연결 모듈(`projects-approval`)에만 두고, 과제 관리와 결재가 **둘 다 켜졌을 때만** 등록합니다. 결재가 꺼져 있으면 견적서를 과제 관리에서 직접 확정합니다.
- 설정이 잘못되면(결재를 끄고 휴가만 켬) 서버가 시작 단계에서 멈춥니다.

---

## 기술적 의사결정 & 트러블슈팅

> 문제 → 원인 → 해결 → 결과의 자세한 과정과 ERD는 [포트폴리오(Notion)](https://thoracic-sign-2d6.notion.site/3faf2fb1bc4080cbba45e591d9c1bdf9)에 정리했습니다.

### 1. 시설 예약 시간 중복 방지 (동시 요청)

- 조회 후 저장 사이의 경쟁 상태를 **트랜잭션 검사 + PostgreSQL exclusion constraint**로 이중 방어
- 같은 시간 동시 요청 10건 → 1건 성공, 9건 409 (e2e)

### 2. 전자결재 동시 승인

- 동시 승인이나 회수 · 승인이 겹쳐도 상태가 꼬이지 않도록, 모든 상태 변경이 **문서 행 조건부 UPDATE**를 먼저 하게 통일
- 동시 승인 5건 → 1건만 성공, 회수와 승인 동시 요청 → 한쪽만 성공 (e2e)

### 3. 결재와 휴가 분리 + 한 트랜잭션 처리

- 결재 본체는 휴가를 모르고, 휴가 모듈이 **문서 유형별 처리기**를 등록해 상신 · 최종 승인 트랜잭션 안에서 연차를 검사 (실패하면 전체 롤백)
- 남은 연차 3일인 회원이 2일짜리 두 건을 동시에 상신 → 1건만 성공 (e2e)

### 4. JWT 인증과 기기별 세션

- Access Token은 stateless(가드가 DB를 조회하지 않음), Refresh Token은 기기별 세션 + rotation + 재사용 감지
- 기기 하나 로그아웃과 모든 기기 로그아웃의 처리 수단을 나눔

### 5. 채팅: 보내기는 REST, 소켓은 받기만

- 이전 SNS 프로젝트의 소켓 전송 · 클라이언트 방 관리 방식에서 생긴 문제(나간 사람이 계속 받음, 전송 성공 여부를 모름)를 개선
- 보내기 · 수정 · 삭제는 **REST**로 기존 가드 · 검증 · 트랜잭션을 그대로 쓰고, 소켓은 **커밋 후 서버 푸시** 전용. 받는 사람은 매번 DB의 활성 참여자로 정함
- 소켓 연결은 access token 만료 시각에 서버가 끊고, 클라이언트가 새 토큰으로 다시 연결

### 그 밖의 결정

- **게시판 권한**: 규칙이 없는 게시판은 관리자만 보는 기본 거부, 부서 · 직급 · 직책 조건 조합
- **기능별 관리자 권한**: 슈퍼관리자가 관리자별 담당 기능을 지정, 마지막 슈퍼관리자는 강등 · 삭제 불가
- **결재라인 스냅샷**: 상신할 때 결재자 정보를 문서에 복사해 인사 이동 후에도 결재 당시 기록 유지
- **본문 HTML 정제**: 에디터 HTML을 백엔드에서 허용 태그만 남기고 저장
- **파일 저장소 추상화**: 추상 클래스 뒤에 로컬 / S3 구현체를 두어 서비스 코드 변경 없이 교체
- **감사 로그 개인정보**: IP · 접속 환경 · 변경 전후 값은 슈퍼관리자에게만 응답(화면에서 숨기지 않고 API 조회 단계에서 뺌)
- **비밀값 관리**: 이미지와 저장소에 비밀값을 두지 않고 서버 env 파일로 주입, S3는 액세스 키 없이 EC2 IAM 역할로 접근

---

## 프로젝트 구조

```text
intranet/
├── backend/                  # NestJS
│   ├── src/
│   │   ├── auth/             # 로그인 · 토큰 · 기기 세션
│   │   ├── users/
│   │   ├── organization/     # 부서 · 직급 · 직책 · 소속
│   │   ├── boards/           # 게시판 · 권한 · 게시글 · 댓글
│   │   ├── reservations/     # 애드온: 시설 예약
│   │   ├── approvals/        # 애드온: 전자결재 (+ leaves/ 휴가 옵션)
│   │   ├── chats/            # 애드온: 채팅 (REST + Socket.IO 푸시, 파일 메시지)
│   │   ├── projects/         # 애드온: 과제 관리 (과제 · 거래처 · 견적 · 매출 · 예산 + 결재 연결 모듈)
│   │   ├── common/           # 파일 · 알림 · 감사 로그 · 공용 유틸
│   │   └── config/           # 애드온 설정 등
│   ├── prisma/               # schema.prisma, migrations, seed
│   └── test/                 # e2e 테스트
├── frontend/                 # Next.js (App Router)
│   └── src/
│       ├── app/              # (auth) · (main) · admin 라우트
│       ├── features/         # 기능별 화면 · 훅
│       └── services/api/     # 백엔드 컨트롤러와 1:1 대응하는 API 함수
```

---

## 로컬 실행

### 준비

- Node.js, PostgreSQL 18 (위 `infra-db` 구성 또는 Docker 컨테이너) <!-- TODO: Node.js 버전, infra-db 저장소 링크 -->


### Backend

```bash
cd backend
cp .env.example .env          # DATABASE_URL, JWT_SECRET, ADDONS 등 설정
npm install
npx prisma migrate deploy
npx prisma db seed            # 기본 데이터 + 테스트 계정
npx tsx prisma/seed-super-admin.ts <사번>   # 첫 슈퍼관리자 지정 (이후 관리자 지정은 화면에서)
npm run start:dev             # http://localhost:3100
```

### Frontend

```bash
cd frontend
cp .env.example .env          # API_SERVER_URL=http://localhost:3100
npm install
npm run dev                   # http://localhost:3000
```

### 테스트

```bash
cd backend
npm test                      # 단위 테스트
npm run test:e2e              # e2e (.env.test.example을 복사한 .env.test의 별도 테스트 DB 사용)
```

---

## 회고 · 개선 계획

<!-- TODO: 완료 후 작성 -->
- 비밀번호 재설정을 관리자 임시 비밀번호 발급에서 메일(AWS SES) 방식으로 전환
- 실시간 알림(Socket.IO) -> 시스템 알림은 60초 주기 조회, 채팅은 소켓 적용 중.
- 근태 관리 애드온 (검토 후 보류)
  - 출퇴근 체크: 직원이 외부 웹/모바일 환경에서 직접 출퇴근을 찍는 방식은 회사 IP로 제한해도 회사 PC에 원격 접속하면 뚫리고, GPS 좌표는 클라이언트에서 조작 가능하다고 판단. 
  - 필요할 경우 출입카드·지문 인식기 같은 출입 통제 장치의 기록을 받아, 직원별 근태 집계 정형 테이블에 기록하는 방식을 검토. 
  - 인사팀 전용 업무 게시판(게시판 권한의 부서 조건으로 인사팀만 읽기·쓰기)에 지각·조퇴·결근의 근거를 첨부와 함께 기록하는 방식으로 대신함. 
