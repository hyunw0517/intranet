# API 문서화 (Swagger) 작업 명세

> 상태: **구현 완료, 브라우저 확인 남음** (2026-11-01 작성, 2026-11-21 착수, 2026-11-22 4장 1~7 완료). 도입은 2026-11-21 사용자 확인(AGENTS.md 18장 기준). 남은 것: 6장 "Try it out으로 로그인 → 보호된 API 호출" 확인.
> API 문서 작업을 요청받으면 이 문서를 먼저 읽고 그 규칙을 따른다.

## 0. 결정 사항 (2026-11-21)

| 항목 | 결정 | 상세 |
|---|---|---|
| 깊이 | **모든 라우트**: 요청 스키마 + 태그·summary + 권한 + 에러. **응답 스키마는 `auth`·`users`·`boards`만** | 3.3, 3.4 |
| 대상 | 핵심 + 애드온 전체 | 4장 |
| 운영 노출 | 운영에도 열고 **Nginx Basic 인증**으로 막는다(사이트 회원 계정과 별개인 `.htpasswd`) | 3.2 |
| 애드온 | 켜진 애드온의 API만 문서에 나온다(등록된 모듈만 스캔) | 3.2 |
| Bearer | 문서 전역에 걸고 `@IsPublic()` 라우트만 해제 | 3.1 |
| 권한 표시 | `@IsPublic`·`@Roles`·`@RequireAdmin` 값을 문서 생성 직후 읽어 자동 표시(데코레이터는 그대로) | 3.3 |
| 응답 클래스 | `dto/*-response.dto.ts` + 컨트롤러 반환 타입 `Promise<응답 클래스>`로 typecheck가 서비스와 맞는지 검사 | 3.4 |
| 에러 | 401/403은 자동, 라우트 고유 400 조건·404·409·429만 그 라우트에 | 3.3 |
| 필드 설명 | DTO 필드 위 `//` 주석을 `/** */`로 바꿔 `introspectComments`로 읽는다 | 3.1 |
| 페이지 응답 | 모듈별 응답 클래스(공통 제네릭 안 씀) | 3.4 |
| 소켓 | Swagger 밖. 5장 가이드에 연결 방법·이벤트 표 | 5장 |
| 하네스 | `@ApiOperation` 누락 검사 추가, rules.json에 새 태그로 등록 | 4장 |
| 언어 | 태그는 `Users (회원)`(영어+한글), summary·description·필드 설명은 한국어 | 3.3 |

## 1. 목표

- 프론트엔드 개발자가 따로 있다고 가정하고, **백엔드 API 호출 방식과 응답 결과**를 한 곳에서 확인할 수 있는 문서를 만든다.
- 엔드포인트별 요청·응답은 **Swagger(`@nestjs/swagger`)로 코드에서 자동 생성**한다. 손으로 쓴 문서는 코드와 어긋나기 때문이다.
- 엔드포인트 목록만으로 전달되지 않는 공통 규약(인증 흐름, 에러 형식, 페이지네이션 등)은 Swagger 설명 또는 이 문서 하단 가이드로 따로 정리한다.

## 2. 참고 프로젝트

`D:\VScode_Workspace\nextjs-starter\onebite-books-server-main` (한입 도서몰 API 서버, NestJS + Prisma + Swagger)

참고할 위치:

| 파일 | 참고할 내용 |
|---|---|
| `src/main.ts` | `DocumentBuilder`로 제목·설명·버전 설정 → `SwaggerModule.createDocument` → `SwaggerModule.setup('api', ...)`로 UI 경로 연결, `swagger-themes`로 다크 테마 |
| `src/book/book.controller.ts` | `@ApiTags`(모듈 묶음, 한글 설명 포함), `@ApiOperation`(summary + description), `@ApiQuery` / `@ApiParam`, `@ApiOkResponse` / `@ApiCreatedResponse` / `@ApiNotFoundResponse`, `@ApiExcludeEndpoint`(문서에서 숨길 라우트) |
| `src/book/entitiy/book.entity.ts` | 응답 타입 클래스에 `@ApiProperty({ description, example })`를 붙여 응답 스키마 정의 |

**그대로 따라 하지 않을 점:**

- **`@ApiBody({ schema: {...} })`를 손으로 쓰지 않는다.** 참고 프로젝트는 CLI 플러그인을 켜지 않아 요청 본문 스키마를 손으로 썼고, 그 결과 실제 DTO와 어긋났다.
  - `POST /book` 문서에는 `id`가 있지만 `CreateBookDto`에는 없다 → 문서대로 보내면 `forbidNonWhitelisted`로 400
  - 문서는 `title`·`author`를 `nullable: true`로 적었지만 DTO는 `@IsNonEmptyString()`(필수)
- **패키지 버전을 그대로 쓰지 않는다.** 참고 프로젝트는 `@nestjs/swagger@^7`(NestJS 10용)이다. Intranet은 NestJS 11이므로 이에 맞는 `@nestjs/swagger` 메이저 버전(11)을 설치한다. 설치 전 context7로 현재 문서를 확인한다.
- `app.enableCors()`, content-type 강제 미들웨어 등 Swagger와 무관한 설정은 가져오지 않는다.
- `swagger-themes`는 선택 사항이다. 의존성을 늘릴 가치가 없으면 기본 테마를 쓴다.

## 3. Intranet에 적용할 규칙

### 3.1 설정

- `nest-cli.json`의 `compilerOptions.plugins`에 `@nestjs/swagger` 플러그인을 켠다.
  - DTO의 필드·타입·optional 여부(`?`)와 class-validator 데코레이터를 읽어 요청 스키마를 자동으로 만든다.
  - `introspectComments: true`를 켜면 DTO 필드의 주석이 description으로 들어간다.
  - 지금 DTO 주석은 전부 `//` 형식이다. 플러그인은 TSDoc 파서로 `/** */` 주석만 읽는다(2026-11-21 설치본 `plugin/utils/ast-utils.js`의 `getDocComment`로 확인). 그래서 **필드 위 주석만 `/** */`로 바꾼다.** 내용은 그대로 두고, 클래스 위 `//*` 주석은 바꾸지 않는다.
  - 같은 옵션은 컨트롤러 메서드 위 `/** */` 주석을 `@ApiOperation`의 summary로도 쓴다. 지금 컨트롤러 주석은 `//`라 영향이 없다.
  - 플러그인은 `nest build`·`nest start`에서만 적용된다. `tsc`(typecheck)와 jest(ts-jest)에는 적용되지 않지만 이 둘은 문서가 필요 없다.
- **`@nestjs/mapped-types` → `@nestjs/swagger`로 교체했다(2026-11-21, 19개 파일).** `OmitType`·`PartialType` 등을 mapped-types에서 가져오면 Swagger 정보가 상속되지 않아, 상속받은 필드가 문서에서 빠진다. (예: `AdminUpdateUserDto extends OmitType(CreateUserDto, ...)`) package.json의 직접 의존성에서도 뺐다(`@nestjs/swagger`가 내부적으로 가지고 있다). 새 DTO도 `@nestjs/swagger`에서 가져온다.
- 설치 버전: `@nestjs/swagger@^11.4.8`(NestJS 11용, 12.x는 NestJS 12용).
- 문서 설정은 `main.ts`에 직접 쓰지 말고 `backend/src/config/swagger.ts`(`setupSwagger`)로 분리해 `main.ts`에서 호출한다.
  - e2e가 쓰는 `configureApp`(`src/app.setup.ts`)에는 넣지 않는다. 테스트에는 문서가 필요 없다.
- **인증 스킴 등록**
  - `.addBearerAuth()` + 문서 전역 보안 요구(`addSecurityRequirements`). 코드의 가드 구조(전역 `AccessTokenGuard`가 기본으로 막고 `@IsPublic()`만 예외)와 같게 만들어, 새 컨트롤러에서 표시가 빠지지 않게 한다.
  - `@IsPublic()` 라우트는 문서에서 전역 요구를 해제한다(라우트별 `security: []`). Swagger 데코레이터로는 해제를 표현할 수 없어 문서 생성 직후 처리한다(`applyAccessRules`, 3.3).
  - `.addBasicAuth()` → `POST /auth/login/emp`에 `@ApiBasicAuth()`
  - refresh 토큰은 HttpOnly 쿠키(`Path=/api/auth`)라 Swagger UI에서 직접 다루지 않는다. 설명(`@ApiOperation.description`)으로 "브라우저 쿠키로 자동 전송"이라고 적는다.

### 3.2 문서 경로와 노출 범위

- 브라우저는 `/api/*`로 호출하고 Next.js rewrite(운영은 Nginx)가 `/api`를 떼고 NestJS(3100)로 넘긴다. NestJS에는 global prefix가 없다.
  - 따라서 Swagger를 NestJS의 `api` 경로에 두면 브라우저 경로가 `/api/api`가 된다. **NestJS 쪽 경로는 `docs`로 두고, 브라우저에서는 `/api/docs`로 접근**하게 한다.
  - Swagger 문서의 서버 주소(`addServer('/api')`)를 지정해 "Try it out" 요청이 rewrite를 거치도록 한다. 그래야 refresh 쿠키(`Path=/api/auth`)도 정상 동작한다.
- **운영 노출: 운영에도 열고 Nginx Basic 인증으로 막는다.** (2026-11-21 결정)
  - Basic 인증은 Nginx의 `.htpasswd` 계정으로 확인하며 사이트 회원·role과 관계없다. 문서를 보여 줄 사람(면접관 등)에게만 계정을 알려 준다.
  - 회원 권한으로 막지 않는 이유: access token은 프론트 메모리에만 있고 refresh 쿠키는 `Path=/api/auth`라, 주소창으로 `/api/docs`를 열 때 서버가 누구인지 알 수 없다.
  - 문서를 열어도 API 자체의 인증·권한 검사는 그대로다. "Try it out"도 로그인 토큰이 있어야 동작한다. 막는 이유는 관리자 API를 포함한 목록이 드러나지 않게 하는 것이다.
  - 막을 경로는 UI와 JSON 스펙(`/api/docs`, `/api/docs-json`) 모두다. 운영 할 일은 `docs/design/need_list.md`(비공개)에 있다.
- **애드온**: 꺼진 애드온은 모듈이 등록되지 않으므로 문서에도 나오지 않는다. 문서가 실제 서버(꺼진 애드온은 404)와 일치한다. 착수 시 `ADDONS`를 바꿔 실제로 빠지는지 확인한다.
- **`/api` → `/api/docs` 이동**: 브라우저에서 `/api`로 들어오면 문서로 보낸다(2026-11-21). 개발은 `frontend/next.config.ts`의 `redirects`(rewrite보다 먼저 확인, 정확히 `/api`만), 운영은 Nginx에 같은 규칙(`docs/design/need_list.md`(비공개)). 백엔드 `GET /`("Hello World!")와 e2e는 그대로 둔다.

### 3.3 컨트롤러에 붙일 데코레이터

| 데코레이터 | 규칙 |
|---|---|
| `@ApiTags('Users (회원)')` | 컨트롤러 클래스마다. 영어 + 괄호 안 한글. 모듈 하나에 컨트롤러가 여러 개(`organization`, `boards`)면 컨트롤러별로 태그를 나눈다 |
| `@ApiOperation({ summary, description })` | [R-DOC-04] 모든 라우트(하네스 `api-docs` 검사, 컨트롤러의 `@ApiTags`도 함께 검사). 한국어. summary는 한 줄, description에는 **상태 제약, 트랜잭션 동작** 등 코드만 봐서는 모르는 규칙을 적는다. 권한 조건은 손으로 쓰지 않는다(아래) |
| 권한 표시 | **문서 생성 직후 `setupSwagger`의 `applyAccessRules`가 자동으로 붙인다**(2026-11-21 구현). 라우트마다 `@IsPublic`·`@Roles`·`@RequireAdmin` 값을 가드와 같은 방식(`getAllAndOverride`, 메서드 → 클래스)으로 읽어 설명 맨 앞에 "**권한**: ADMIN 이상 + 관리자 기능 `USERS`" 등을 붙이고, 401(로그인 필요)·403(권한 없음) 응답을 넣는다. 권한 데코레이터는 고치지 않아 인증 코드는 Swagger를 모르고, 문서와 실제 검사가 어긋나지 않는다. 문서 라우트와 메서드는 operationId(`컨트롤러클래스_메서드`)로 짝지으므로 **컨트롤러 클래스 이름은 겹치면 안 된다**(짝을 못 찾으면 시작 로그에 경고) |
| `@ApiOkResponse` / `@ApiCreatedResponse({ type })` | 응답 스키마 대상 모듈(`auth`·`users`·`boards`)만. 응답 타입 클래스를 지정한다 (3.4) |
| 에러 응답 | 401(Bearer)·403(권한 데코레이터)은 자동으로 붙인다. 라우트 고유 에러(400 검증 외 조건, 404, 409, 429)만 그 라우트에 붙이고 어떤 경우인지 설명을 적는다 |
| `@ApiExcludeEndpoint()` | 문서에 노출하지 않을 라우트 (예: `app.controller`의 헬스 체크) |
| `@ApiQuery` / `@ApiParam` | 쿼리를 DTO로 받는 경우 플러그인이 처리하므로 붙이지 않는다. `ParseIntPipe`로 받는 `:id`처럼 DTO가 없을 때만 필요 시 추가 |

- `@ApiBody`는 붙이지 않는다 (플러그인 + DTO로 생성). 파일 업로드(multipart)처럼 DTO로 표현되지 않는 경우만 예외.

### 3.4 응답 타입

- **대상: `auth`·`users`·`boards`만.** 나머지 모듈은 응답 스키마 없이 요청·권한·에러까지만 한다. (2026-11-21 결정. 컨트롤러에 반환 타입 표기가 없고 라우트가 238개라 전부 하면 비용이 크다)
- 서비스가 Prisma 결과를 그대로 반환하면 런타임 타입 정보가 없어 Swagger가 응답 스키마를 알 수 없다.
- 응답 전용 클래스를 둔다. 위치는 각 모듈의 `dto/` 안 `*-response.dto.ts` (예: `users/dto/user-response.dto.ts`(예정)). 참고 프로젝트의 `entitiy/` 폴더 방식은 쓰지 않는다.
  - 서비스는 그대로 Prisma 결과를 반환한다(클래스 인스턴스로 변환하지 않는다).
  - **컨트롤러 반환 타입을 `Promise<응답 클래스>`로 적는다.** 서비스 `select`의 결과와 응답 클래스의 필드가 다르면 typecheck가 잡으므로 문서와 코드가 어긋나지 않는다. 플러그인도 반환 타입으로 응답 스키마를 읽는다.
  - 비밀번호 해시 등 전역 omit 필드는 응답 클래스에 넣지 않는다.
- **BigInt id**(`Notification`, `Audit`, `ApprovalDocumentHistory`)는 응답 시 문자열로 변환되므로 `type: String`으로 문서화한다.
- **Date**는 ISO 문자열로 나간다.
- **페이지네이션**: `common/dto`의 `PagePaginationDto` / `CursorPaginationDto`가 요청 쪽이다. 응답(목록 + 전체 개수 / 다음 커서)은 **모듈별 응답 클래스**로 둔다(예: `UserListResponse`). 대상 모듈이 3개뿐이라 공통 제네릭(`ApiExtraModels` + `getSchemaPath`)은 쓰지 않는다.
- enum(`UserRole`, `UserStatus`, `BoardType` 등)은 `@ApiProperty({ enum: ..., enumName: ... })`로 이름을 붙여 스키마에서 재사용되게 한다.
- **기본값이 있는 필드**(`page: number = 1`처럼 `?` 없이 초기값만 있는 필드)는 플러그인이 필수로 표시한다. 실제로는 생략할 수 있으므로 `@ApiProperty({ required: false, default: ... })`를 붙인다. 공통 페이지 DTO(`take`·`order`·`page`)는 2026-11-21에 처리했고, 모듈 DTO의 `order`·`scope` 등은 그 모듈 차례에 같은 규칙으로 처리한다.

## 4. 작업 순서

브랜치는 `feature/swagger` 하나에서 진행한다.

1. ✅ `@nestjs/swagger` 설치 (NestJS 11 호환 버전 확인), `nest-cli.json` 플러그인 설정, `@nestjs/mapped-types` import 교체
2. ✅ `backend/src/config/swagger.ts` 작성 → `main.ts`에서 호출, `/api/docs` 접근 확인, `ADDONS`를 바꿔 꺼진 애드온이 빠지는지 확인 (2026-11-21: 전부 켬 238개 라우트 / 전부 끔 97개, 토큰 없이 문서 200·API 401, 화면 파일은 상대 경로 `./docs/...`라 `/api/docs`에서도 맞다. 브라우저에서 `/api/docs` 직접 확인은 아직)
3. ✅ 인증 스킴(Bearer 전역 / Basic) 등록, `@IsPublic()` 해제 처리, `@Roles`·`@RequireAdmin` 권한 표시 (2026-11-21: 238개 중 공개 9 · 로그인만 9 · USER 이상 149 · ADMIN 71, 경고 없음. `POST /auth/login/emp`만 Basic. UI에서 로그인 → 토큰 넣고 호출은 브라우저 확인 필요)
4. 모듈 단위로 진행: `auth` → `users` → `organization` → `boards` → `common` → 애드온(`reservations` → `approvals` → `chats` → `projects`)
   - 모듈마다 DTO 필드 주석 `/** */` 변환 → `@ApiTags`·`@ApiOperation` → (대상 모듈만) 응답 클래스 → 에러 응답 순서
   - ✅ `auth` (2026-11-21): 12개 라우트 태그·summary·에러, 응답 클래스 `auth/dto/auth-response.dto.ts`(컨트롤러 반환 타입으로 지정), DTO 필드 설명. 회원가입이 쓰는 `users/dto/create-user.dto.ts`는 주석이 없어 검증 규칙으로 확인되는 설명을 새로 썼다. `GET /`("Hello World!")는 `@ApiExcludeEndpoint()`로 문서에서 숨김(라우트·e2e는 유지)
   - 참고: 이 저장소에서 사용자 입력 오류·없는 회원은 대부분 400(`BadRequestException`)이다(중복 사번·이메일, 존재하지 않는 회원 포함). 문서도 실제 코드대로 400으로 적는다
   - ✅ `users` (2026-11-21): 17개 라우트, 응답 클래스 `users/dto/user-response.dto.ts`(내 정보·목록·상세·현황·검색), 페이지 meta는 users·boards 공용 `common/dto/page-meta-response.dto.ts`. 요청 DTO enum에 이름(`UserRole`·`UserStatus`·`AdminPermission`·`UserSortBy`·`SortOrder`)
   - ✅ `organization` (2026-11-21): 컨트롤러 5개(부서·직급·직책·회원 소속·조직도) 27개 라우트, 태그는 컨트롤러별. 응답 스키마 대상 아님. 직급·직책 목록의 `sortBy`·`order`(기본 ASC) 기본값 표시
   - ✅ `boards` (2026-11-21): 컨트롤러 5개(게시판·게시판 권한·게시글·댓글·캘린더) 27개 라우트, 응답 클래스 `boards/dto/board-response.dto.ts`·`post-response.dto.ts`·`comment-response.dto.ts`(익명 게시판·삭제 댓글처럼 형태가 갈리는 응답도 typecheck 통과). 첨부 다운로드는 `@ApiProduces('application/octet-stream')` + binary 응답.
   - 발견 후 수정(2026-11-21 사용자 결정): 게시판명 길이가 생성 1~50자·수정 1~100자로 달라 1~100자로 맞췄다(백엔드 `CreateBoardDto`, 프론트 `board-form-dialog.tsx` 검사). `CreateBoardDto`의 `isAnonymous`·`allowSecret`에 `?`를 붙여 타입과 `@IsOptional`을 맞췄다(동작 변화 없음, 생략 시 DB 기본값 false)
   - 발견 후 수정(2026-11-21 사용자 결정): 댓글 목록은 API가 페이지 없이 전체 트리를 주고 화면(`comment-section.tsx`)이 스레드 단위로 페이지를 나누는데, 컨트롤러 주석은 "(페이지)", 서비스 메서드는 `paginateComment`였다. 주석을 실제 동작으로 고치고 메서드 이름을 `getCommentTree`로 바꿨다
   - ✅ `common` (2026-11-21): 컨트롤러 5개(파일·알림·감사 로그·공휴일·애드온) 13개 라우트. 업로드 2개는 `@ApiConsumes('multipart/form-data')` + `@ApiBody`(multipart 예외), 공개 이미지·썸네일은 binary 응답. 감사 로그 enum 이름(`AuditActionType`·`AuditTargetType`). 라우트가 없는 `CommonController`는 손대지 않았다. **핵심 모듈 완료, 남은 것: 애드온 4개(141개 라우트)**
   - ✅ `reservations` (2026-11-21): 컨트롤러 4개(시설 분류·시설·사용 불가 기간·예약) 27개 라우트. 설명은 features.md 6장 규칙과 서비스 검사(분류 규칙 위반 400, 겹침 409, 지난 예약 권한 표)로 썼다. `FacilityReservationStatus` enum 이름
   - ✅ `approvals` (2026-11-21): 컨트롤러 5개(결재 문서·결재라인 템플릿·결재라인 관리자·휴가·연차 관리) 32개 라우트. 설명은 features.md 7.4·7.5 규칙(상태 전이, 병렬 단계, 결재함, 열람 범위, 휴가 신청 규칙, 연차 조정)과 서비스 검사로 썼다. enum 7종 이름(`ApprovalDocumentType`·`ApprovalStatus`·`ApprovalBox`·`ApprovalLineScope`·`ApprovalLineManagerScope`·`LeaveType`·`LeaveUnit`)
   - ✅ `chats` (2026-11-21): 컨트롤러 3개(채팅방·메시지·파일) 21개 라우트. 설명은 features.md 8.3~8.5(방 규칙·메시지 규칙·파일 메시지·읽음)와 서비스 검사로 썼다. 파일 보내기 2개는 multipart(`files` 필드), 다운로드·썸네일은 binary 응답. 소켓 이벤트는 5장 가이드에 따로 적는다
   - 발견(코드는 그대로 둠): `ChatMessageContentDto` 클래스 주석의 "(파일 메시지는 다음 단계)"는 파일 메시지가 이미 별도 API로 구현돼 있어 지금 코드와 맞지 않는다
   - ✅ `projects` (2026-11-22): 파일 7개에 컨트롤러 11개(프로젝트·협력사·참여자·과제·거래처·견적서·견적 결재 상신·매출·비용 항목·전사 통계·예산) 61개 라우트. 설명은 docs/design/projects.md(권한 표, 견적 버전·확정, 매출 청구·수금, 예산·지출)와 서비스 검사로 썼다. 목록 `scope`는 기본값 표시. **4단계 완료: 문서의 237개 라우트(숨긴 `GET /` 제외) 모두 summary·태그 있음**
   - 발견(코드는 그대로 둠): `ProjectListQueryDto` 클래스 주석은 "scope=all: 전체 (과제 관리 관리자만)"이지만, 코드와 projects.md(11/17 결정)는 USER 이상 누구나 전체 목록을 본다. 문서는 실제 동작대로 적었다
5. 모듈마다 생성된 스키마가 실제 DTO·응답과 맞는지 UI에서 요청을 보내 확인한다 (참고 프로젝트처럼 문서와 코드가 어긋나지 않도록)
6. ✅ 하네스 검사 추가 (2026-11-22): `harness/checks/api-docs.mjs` - `@ApiOperation` 없는 라우트, `@ApiTags` 없는 컨트롤러를 오류로 잡는다(`@ApiExcludeEndpoint`·`@ApiExcludeController`는 제외). 규칙 R-DOC-04로 `harness/rules.json`에 등록, [harness.md](harness.md) 4장 반영. 만들다가 공용 컨트롤러 파서가 문자열 안의 괄호(Swagger 설명의 `[from, to)`)를 데코레이터 괄호로 세어 **라우트 5개가 R-AUTH-01 검사에서도 빠지던 문제**를 발견해 고쳤다(문자열 내용을 지운 뒤 파싱)
7. ✅ 공통 규약 가이드를 이 문서 5장에 작성한다 (2026-11-22: 호출 경로, 인증 흐름, 에러 응답·상태 코드 관례, 페이지·커서 목록, 일괄 처리, 값 형식, 파일, 채팅 소켓, 애드온)

## 5. 공통 규약 가이드

Swagger(`/api/docs`)의 라우트별 설명으로 표현하기 어려운 공통 규칙. 값은 2026-11-22 코드 기준이다.

### 5.1 호출 경로

- 브라우저는 같은 출처의 **`/api/*`** 로 호출한다. 개발은 Next.js rewrite(`frontend/next.config.ts`), 운영은 Nginx가 `/api`를 떼고 NestJS(3100)로 넘긴다. NestJS에는 global prefix가 없다.
  - 예: 브라우저 `GET /api/users/me` → NestJS `GET /users/me`. Swagger 문서의 경로는 NestJS 기준(`/users/me`)이고 서버 주소가 `/api`다.
- 같은 출처라 CORS 설정이 없고, NestJS가 내려주는 refresh 쿠키(`Set-Cookie`)가 그대로 저장된다.
- `/api` 자체로 들어오면 `/api/docs`로 이동한다(개발은 `next.config.ts`의 redirect, 운영은 Nginx).

### 5.2 인증 흐름

| 토큰 | 전달 | 유효시간 | 검증 |
|---|---|---|---|
| access token | 응답 본문 `{ accessToken }` → 요청 헤더 `Authorization: Bearer` | 10분 | 서명·만료 + `tokenVersion`(Redis, 다르면 DB로 확인) |
| refresh token | HttpOnly 쿠키 `refreshToken`(`Path=/api/auth`, `SameSite=Lax`, https면 `Secure`) | 유휴 1일(재발급마다 연장), 세션 절대 7일 | stateful (기기 세션 `AuthSession`, 재발급마다 교체) |

1. **로그인** `POST /auth/login/emp`: `Authorization: Basic base64(사번:비밀번호)`, 본문 `{ rememberMe }`. `rememberMe: false`면 refresh 쿠키가 세션 쿠키(브라우저를 닫으면 사라짐)다.
2. 이후 요청은 access token을 `Authorization: Bearer`로 보낸다. 프론트는 access token을 **메모리에만** 둔다(localStorage에 저장하지 않음).
3. **401**이면 `POST /auth/token/access`로 한 번 재발급하고(쿠키는 브라우저가 자동 전송) 원래 요청을 한 번 다시 보낸다. 재발급도 401이면 로그인이 만료된 것이다.
   - 재발급 때 refresh token도 새 것으로 바뀐다(rotation). 이미 바뀐 직전 토큰이 다시 오면 탈취로 보고 그 세션을 끊는다. 단, 교체 후 1분 안의 직전 토큰은 다른 탭의 동시 재발급으로 보고 허용한다.
4. **403**은 권한 문제라 재발급해도 결과가 같다. 재발급하지 않는다.
5. 관리자 권한 회수·퇴사·비활성·비밀번호 변경·모든 기기 로그아웃은 `tokenVersion`을 올려 기존 access·refresh token을 **바로** 무효로 만든다(401). 권한이 늘어난 것과 기기 하나만 로그아웃한 것은 access token에 최대 10분 뒤 반영된다.
- 로그인·회원가입은 라우트마다 **IP당 1분 20회**를 넘으면 429(1분 뒤 풀림)(`@nestjs/throttler`). 로그인 실패는 계정 기준으로 **5회마다 10분 → 30분 → 1시간** 잠기고(429), 성공하거나 관리자가 해제하면 초기화된다. 실패 메시지는 원인(없는 사번·틀린 비밀번호)을 구분하지 않는다.
- 상세와 프론트 구현은 [frontend/fe-01-auth.md](frontend/fe-01-auth.md), [backend/jwt-auth.md](backend/jwt-auth.md).

### 5.3 에러 응답

NestJS 기본 형식 그대로다(전역 예외 필터는 5xx 로그만 남기고 형식은 바꾸지 않는다).

```json
{ "statusCode": 400, "message": "이미 사용 중인 사원번호입니다.", "error": "Bad Request" }
```

- **입력 검증 실패**(ValidationPipe)는 `message`가 **문자열 배열**이다. DTO에 없는 필드를 보내도 400(`forbidNonWhitelisted`).
- 5xx는 내부 정보를 숨기고 `{ "statusCode": 500, "message": "Internal server error" }`.
- 상태 코드 사용 (이 프로젝트의 관례)

| 코드 | 쓰는 경우 |
|---|---|
| 400 | 입력 검증 실패, 업무 규칙 위반. **중복(이미 사용 중인 사번·이메일)·존재하지 않는 회원·부서 등도 400인 곳이 많다** (라우트 설명의 400 항목 참고) |
| 401 | 토큰 없음·만료, 로그인 실패 |
| 403 | 권한 없음 (재발급하지 않는다) |
| 404 | 대상이 없음. **볼 권한이 없는 대상을 숨길 때도 404** (게시판 읽기 권한, 결재 문서 열람, 채팅방) |
| 409 | 동시 처리 충돌(조건부 UPDATE 0행, DB 제약), 이미 처리됨, 상태가 맞지 않음 |
| 413 | 업로드 용량 초과 |
| 429 | 요청 수 제한, 로그인 잠금 |

### 5.4 목록 (페이지네이션)

| 방식 | 요청 | 응답 | 쓰는 곳 |
|---|---|---|---|
| 페이지 | `page`(기본 1), `take`(기본 20, 최대 100), `order`(`asc`·`desc`, 기본 `desc` - 목록마다 다를 수 있음), 도메인별 `sortBy` | `{ data: [...], meta: { page, take, total, totalPages, hasNext, hasPrevious } }` | 관리자 회원 목록, 게시글, 예약 등 |
| 커서 | `cursor`(마지막으로 받은 id, 첫 요청은 생략), `take` | `{ data: [...], meta: { take, nextCursor, hasNext } }` | 알림, 감사 로그, 채팅 메시지·파일 |

- 커서 목록은 항상 최신순(id 내림차순)이라 `order`를 받지만 쓰지 않는다.
- 정렬 값이 같은 행은 마지막에 `id`로 순서를 고정한다(페이지 경계에서 누락·중복 방지).
- 쿼리 문자열의 날짜·시각에 들어가는 `+09:00`은 `%2B09:00`으로 인코딩한다(`+`는 공백으로 바뀐다).

### 5.5 일괄 처리

- `ids` 배열을 받는 API(회원 권한·상태·삭제, 예약 취소·삭제·시간 변경 등)는 단건 API와 **같은 서비스**를 쓴다.
- **한 건이라도 처리할 수 없으면 전체 실패**(트랜잭션 롤백). 처리 중 다른 요청이 대상을 바꿨으면(조건부 UPDATE 건수가 다르면) 400 또는 409로 실패한다.
- 개수 제한은 API마다 다르다(회원 200, 예약 100).

### 5.6 값 형식

| 값 | 형식 |
|---|---|
| BigInt id (`Notification`, `Audit`, `ApprovalDocumentHistory`) | **문자열** (JSON에 BigInt가 없어 서버가 바꿔 보낸다) |
| 금액 (과제 관리, `Decimal(15,0)` 원화 정수) | 요청은 숫자, 응답은 **문자열**. 합계는 문자열을 `BigInt`로 바꿔 더한다 |
| 날짜·시각 (`DateTime`) | ISO 문자열 (UTC, 예: `2026-11-22T01:00:00.000Z`). 화면은 KST로 표시 |
| 날짜만 (생일·입사일·견적일 등) | 요청은 `YYYY-MM-DD`, 응답은 그날 UTC 자정의 ISO 문자열 |
| 시각 입력 (예약·캘린더 조회) | 시간대가 있는 ISO 문자열 (`2026-11-12T10:00:00+09:00`). 업무 판단(요일·하루 안·운영 시간)은 KST |
| 시간대 범위 | `[시작, 종료)` - 끝나는 시각에 시작하는 것은 겹치지 않는다 |

### 5.7 파일

- **본문 이미지**(게시글·프로필): `POST /common/files/images`로 먼저 올리고(multipart, 필드 `file`) 본문 HTML에 공개 주소(`/api/common/files/images/<uuid>`)를 넣거나 id를 보낸다. 로그인 없이 열리는 uuid 주소다.
- **첨부**(게시글·결재·매출·지출): `POST /common/files/attachments`로 먼저 올리고 저장할 때 `attachmentIds`로 연결한다. 공개 주소가 없고, 연결된 대상의 다운로드 API가 권한을 확인한 뒤 내려준다. `<a href>`로는 Bearer 헤더를 보낼 수 없어 fetch로 받는다.
- **채팅 파일**은 업로드와 메시지 생성이 한 요청이다(`POST /chats/:roomId/images`·`/files`).
- 올렸지만 연결하지 않은 파일은 쓰이지 않는다. 내가 올린 미연결 파일만 연결할 수 있다.

### 5.8 채팅 Socket.IO

**보내기·수정·삭제·읽음·방 관리는 모두 REST**이고, 소켓은 서버 → 클라이언트 푸시만 한다(클라이언트 → 서버 이벤트 없음). 서비스가 트랜잭션 커밋 후 푸시하고, 푸시가 실패해도 업무는 성공이다(화면은 재연결·새로고침 때 REST로 다시 받는다).

연결:

```ts
io('/chats', {
  path: '/api/socket.io',                                // 운영·개발 모두 /api/socket.io → NestJS /socket.io/
  auth: (cb) => cb({ token: getAccessToken() ?? '' }),   // handshake에 access token
});
```

- handshake에서 토큰(서명·만료)과 회원(삭제 안 됨·`tokenVersion`·재직·USER 이상)을 DB로 한 번 확인한다. 실패하면 `connect_error`에 메시지가 온다(토큰 만료면 재발급 후 다시 연결).
- 연결되면 자기 `user:{id}` room에 들어간다. 채팅방 room은 없고, 서버가 매번 DB의 활성 참여자를 골라 각자의 room으로 보낸다.
- **access token 만료 시각에 서버가 연결을 끊는다.** disconnect 이유가 `io server disconnect`면 클라이언트가 최신 토큰으로 다시 `connect()`한다. 권한 변경·퇴사·로그아웃이 소켓에는 최대 10분 안에 반영된다(REST는 바로).

서버 → 클라이언트 이벤트 (namespace `/chats`):

| 이벤트 | 받는 사람 | payload |
|---|---|---|
| `message:created` | 방의 활성 참여자 | 메시지 (`ChatMessageView` - 메시지 목록 API의 한 행과 같은 형태, 시스템 메시지 포함) |
| `message:updated` | 〃 | 수정된 메시지 |
| `message:deleted` | 〃 | `{ roomId, messageId }` |
| `room:read` | 〃 | `{ roomId, userId, lastReadMessageId }` - 화면이 메시지별 안 읽은 사람 수를 다시 계산 |
| `room:updated` | 〃 (새로 들어온 사람 포함). 나만 보는 이름 변경·1:1 열기는 본인(다른 탭)에게만 | `{ roomId }` - 방 정보·참여자가 바뀜(생성·초대·내보내기·나가기·방장 변경·이름 변경). 화면이 방 상세를 다시 받는다 |
| `room:removed` | 내보내진 사람, 나간 본인(다른 탭) | `{ roomId }` - 목록에서 제거 |

규칙 원본은 [design/features.md](design/features.md) 8장.

### 5.9 애드온

- 서버 `.env`의 `ADDONS`로 켠 애드온만 API가 있다. 꺼진 애드온의 API는 404이고 Swagger 문서에도 없다.
- 프론트는 `GET /common/addons`의 `{ enabled }`로 메뉴·화면을 정한다. 상세는 [design/addons.md](design/addons.md).

## 6. 완료 기준

- `/api/docs`에서 모든 컨트롤러가 태그별로 보이고, `@ApiExcludeEndpoint` 대상 외에 누락이 없다
- 모든 라우트에 summary가 있고(하네스 검사 통과), 권한 조건이 데코레이터로 자동 표시된다
- 공개 라우트(`@IsPublic()`)에는 자물쇠 표시가 없고, 나머지에는 있다
- 요청 본문은 플러그인으로 생성되며 `@ApiBody` 수동 스키마가 없다 (multipart 예외). 상속 DTO의 필드가 빠지지 않는다
- `auth`·`users`·`boards`의 라우트에 응답 클래스가 지정되어 있고, 컨트롤러 반환 타입이 그 클래스다
- 꺼진 애드온의 API가 문서에 없다
- UI의 "Try it out"으로 로그인 → 보호된 API 호출이 동작한다
- 운영 Nginx Basic 인증 설정이 `docs/design/need_list.md`(비공개)에 있다
- 작업 중 결정 사항을 `docs/devlog/`에 기록한다
