# FE-23 통합검색 (게시판 글)

> 규칙은 [features.md](../design/features.md) 5.3 "통합검색", API는 Swagger `Search (통합검색)` 태그.

## 1. 화면

- 헤더 오른쪽(직원용 화면만)에 검색창. 넓은 화면은 입력창, 좁은 화면(`md` 미만)은 돋보기 아이콘이 검색 페이지로 이동한다. 승인 전(GUEST)은 숨긴다.
- 결과 페이지 `/search`
  - `?q=` : 게시판별 묶음. 묶음 제목은 "카테고리 · 게시판 이름 N건", 게시판마다 최신 5개, 더 있으면 [더보기]
  - `?q=&board=<id>&page=` : [더보기]. 그 게시판의 결과만 20개씩 페이지로, 위에 "← 전체 검색 결과"
- 결과 한 줄: 제목(본인 비밀글이면 자물쇠) / 본문 미리보기(서버가 100자로 자른 값, 화면은 최대 2줄) / 작성자·작성일. 행 전체가 게시글 상세 링크다.

## 2. 파일

```text
app/(main)/search/page.tsx                  # 제목 + Suspense (useSearchParams)
components/layout/app-header.tsx            # variant === "main"일 때 HeaderSearch
features/board/
├── search-href.ts                          # /search 주소 만들기 (q, board, page)
├── hooks/use-post-search.ts                # postSearchKeys, usePostSearch, useBoardPostSearch
└── components/
    ├── header-search.tsx                   # 헤더 검색창
    └── search-view.tsx                     # 검색 폼, 묶음 결과, [더보기] 결과, 결과 목록
services/api/post-search.ts                 # GET /boards/search, /boards/search/:boardId (post-search.controller와 1:1)
types/post.ts                               # PostSearch* 응답 타입
```

## 3. 요청 흐름

```text
헤더 검색창 submit → router.push("/search?q=…")
  → SearchView가 URL에서 q·board·page를 읽는다
  → board 없음: usePostSearch(q)        → GET /boards/search?q=
     board 있음: useBoardPostSearch(…)  → GET /boards/search/:boardId?q=&page=
```

## 4. 설계 포인트

- **검색 조건을 URL에 둔다**: 결과에서 상세로 갔다가 뒤로 가기·새로고침해도 같은 결과가 나온다. 페이지 이동은 `router.replace`(기록을 쌓지 않음), 새 검색은 `router.push`.
- **검색어 길이 안내는 결과 페이지 한 곳에서**: 헤더는 바로 이동하고, 2자 미만이면 결과 페이지가 요청하지 않고 안내만 보여 준다. 서버도 2~50자가 아니면 400.
- **queryKey는 `postKeys.search()` 아래**: 관리자가 게시판 설정을 바꿔 `boardKeys.all`을 무효화하면 검색 캐시도 함께 무효화된다. 글 작성·수정·삭제 후에도 `usePostCache().invalidateLists()`가 검색 캐시를 함께 무효화해, 결과에서 글을 지우고 뒤로 가기로 돌아왔을 때 지운 글이 보이지 않는다.
- **URL의 게시판·페이지는 양의 정수만 쓴다**: `board=1.5`처럼 주소를 직접 고친 값은 서버에 묻지 않고 "검색할 수 없는 게시판" 안내를 보여 준다.
- **권한·가리기는 서버가 한다**: 비밀글은 본인 글만 오고, 익명 게시판의 남의 글은 작성자가 null로 온다. 화면은 `PostAuthorLabel`로 "익명"을 표시할 뿐이다.
- **헤더 검색창 컴포넌트는 게시판 기능 폴더에 둔다**: 검색 대상이 게시판 글뿐이라서. 헤더(`components/layout`)는 알림·채팅 버튼처럼 기능 폴더의 컴포넌트를 가져다 쓴다.
