# FE-24 로그인 화면 체험계정

공개 데모 사이트에서 방문자가 계정을 옮겨 적지 않고 버튼 한 번으로 로그인하게 한다. 데모 배포에서만 켜진다.

## 동작

- 로그인 버튼 바로 아래 **[체험계정]** 버튼 → 누르면 계정 목록이 펼쳐진다(직급 · 쓸 수 있는 관리 기능 · 사번).
- 목록에서 하나를 누르면 사번·비밀번호 입력란을 채우고 바로 로그인한다. 로그인 유지 체크 상태는 그대로 따른다.
- 계정은 README "데모" 표와 같은 7명, 비밀번호는 seed 규칙 `[사번]!@#$`.

## 구조

| 파일 | 역할 |
|---|---|
| `frontend/src/app/(auth)/login/page.tsx` | 서버 컴포넌트. `DEMO_MODE`를 요청 때 읽어 켜져 있을 때만 계정 목록을 props로 넘긴다 |
| `frontend/src/features/auth/demo-accounts.ts` | 계정 목록. 로그인 페이지(서버)만 import 한다 |
| `frontend/src/features/auth/components/demo-account-list.tsx` | [체험계정] 버튼과 펼침 목록(`Collapsible`) |
| `frontend/src/features/auth/components/login-form.tsx` | `demoAccounts`가 있으면 목록을 그리고, 고른 계정으로 같은 로그인 mutation을 호출 |

## 설계 포인트

- **빌드 때가 아니라 요청 때 읽는다.** 이미지는 CI에서 한 번 빌드해 배포하므로 `NEXT_PUBLIC_*`(빌드 때 번들에 박힘)를 쓰면 켜고 끄려고 다시 빌드해야 한다. 페이지에서 `await connection()`으로 동적 렌더링을 지정하고 서버 전용 `process.env.DEMO_MODE`를 읽는다.
- **데모가 아니면 계정 정보가 브라우저로 가지 않는다.** 목록은 서버 모듈에만 있고 클라이언트 컴포넌트는 타입만 import 한다(`import type`은 번들에서 지워짐). 꺼진 배포의 응답·번들에는 사번·비밀번호가 없다.
- **로그인 경로는 하나.** 체험계정도 폼 제출과 같은 `useMutation`(`login`)을 쓰므로 오류 표시·중복 클릭 방지·로그인 후 이동(GuestOnlyGate)이 그대로 적용된다.
- 켜는 곳: `docker-compose.prod.yaml`의 `intranet-frontend.environment.DEMO_MODE`. 로컬은 `frontend/.env`에 `DEMO_MODE=true`.

## 배경

운영 nginx 로그에서 지원 서류를 보고 들어온 방문자가 README의 대표이사 계정으로 로그인하다 실패하고 떠난 기록이 있었다(입력 오류로 추정, 실패 메시지는 원인을 구분하지 않음). 입력 자체를 없애는 방식으로 해결했다.
