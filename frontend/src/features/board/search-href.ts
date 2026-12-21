// 통합검색 페이지 주소: /search?q= (요약), board를 주면 그 게시판의 [더보기], page는 2쪽부터만 붙인다.
export function searchHref(q: string, boardId?: number, page = 1) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (boardId) params.set("board", String(boardId));
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/search?${qs}` : "/search";
}
