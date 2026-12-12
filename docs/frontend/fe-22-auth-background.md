# FE-22 인증 화면 배경 (도시 사진 + 마우스 parallax)

> 작성일: 2026-12-11 · 디자인 규칙의 예외는 [frontend_requirements.md](../frontend_requirements.md) 2.1

## 1. 한 장 요약

```text
(auth) 레이아웃 (로그인·회원가입)
└── <main class="relative isolate bg-sidebar">   ← bg-sidebar는 이미지가 오기 전 바탕색
    ├── <AuthBackground />   fixed, -z-10, 라이트/다크 이미지를 CSS 배경으로
    │     └── 이미지 층: 화면보다 24px 크게(-inset-6), 마우스와 반대로 최대 16px 이동
    ├── 우측 상단 테마 버튼   헤더와 같은 ThemeToggle(라이트·다크·시스템), 반투명 바탕(bg-background/70 + blur)
    ├── 카드 (기존 그대로 + shadow-lg, my-auto로 세로 가운데)
    └── <AuthFooter />   하단 저작권·데모 안내·GitHub 링크
```

- 로그인 전에도 테마를 바꿔 배경(낮·야경)을 고를 수 있다. 선택은 `next-themes`가 localStorage에 저장하므로 로그인 후 화면에도 이어진다.

- 로그인 이후 업무 화면은 바뀌지 않는다. 인증 화면만 첫인상을 위해 사진을 쓴다.

## 2. 파일

| 파일 | 역할 |
|---|---|
| `frontend/src/features/auth/components/auth-background.tsx` | 배경 + parallax (클라이언트 컴포넌트) |
| `frontend/src/features/auth/components/auth-footer.tsx` | 하단 한 줄 안내 (서버 컴포넌트). 고정 위치가 아니라 카드 아래에 이어져, 가입 폼이 길어도 겹치지 않음 |
| `frontend/src/app/(auth)/layout.tsx` | 배경을 넣고, `isolate`로 배경이 바탕색 위·카드 아래에 그려지게 함 |
| `frontend/public/images/auth/login-city-light.webp` | 라이트 모드 (낮) |
| `frontend/public/images/auth/login-city-dark.webp` | 다크 모드 (야경) |
| `frontend/Dockerfile` | `public` 폴더를 운영 이미지에 복사 ([fe-21-docker.md](fe-21-docker.md)) |

## 3. 결정 사항

| 항목 | 선택 | 이유 |
|---|---|---|
| 이미지 형식 | WebP (품질 85) | 생성 원본 PNG 약 1.7MB → 66KB·94KB. 하늘처럼 색이 서서히 변하는 부분은 압축을 세게 하면 줄무늬가 생겨 85로 둠. 원본 PNG는 저장소에 넣지 않음 |
| 이미지 넣는 방법 | CSS 배경(`bg-[url()]` + `dark:`) | 테마 클래스(`next-themes`, `attribute="class"`)에 따라 CSS가 고르므로 서버 렌더링과 어긋남(hydration)·깜빡임이 없고, 브라우저는 쓰는 쪽 이미지만 받음. `next/image`로 하면 테마를 JS로 알아야 해서 처음에 잘못된 이미지가 보이거나 둘 다 받게 됨 |
| 움직임 처리 | `requestAnimationFrame` 안에서 DOM `transform`만 변경 | `mousemove`마다 React state를 바꾸면 초당 수십 번 다시 렌더링됨. transform은 레이아웃 계산 없이 GPU 합성만 함 |
| 움직이지 않는 경우 | `(pointer: fine)`이 아니거나 `prefers-reduced-motion: reduce` | 터치 기기는 마우스가 없고, 동작 줄이기 설정을 켠 사용자는 움직임을 원하지 않음 |
| 이동 폭 | 최대 16px, 이미지는 24px 크게 | 이동 폭보다 크게 펼쳐 가장자리 빈 곳이 보이지 않게 함 |
| 이미지 위치 | `bg-cover bg-bottom` | 건물이 아래쪽에 있어 좁은 화면에서도 스카이라인이 남고, 가운데(카드 자리)는 하늘이라 글자가 잘 읽힘 |
