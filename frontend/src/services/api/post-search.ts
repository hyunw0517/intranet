// 백엔드 post-search.controller 대응 (/boards/search/*)
import { apiFetch } from "@/services/api-client";
import type { PostSearchPageResult, PostSearchResult } from "@/types/post";

// 검색어는 앞뒤 공백을 뺀 2~50자 (아니면 400)
export const SEARCH_QUERY_MIN = 2;
export const SEARCH_QUERY_MAX = 50;

// 읽을 수 있는 일반·공지·앨범 게시판(캘린더 제외)의 제목·본문·작성자 검색, 게시판별 최신 5개
export function fetchPostSearch(q: string) {
  return apiFetch<PostSearchResult>("/boards/search", { query: { q } });
}

// [더보기]: 같은 조건으로 게시판 하나 (최신순 페이지). 검색 대상이 아닌 게시판은 404
export function fetchBoardPostSearch(boardId: number, query: { q: string; page?: number; take?: number }) {
  return apiFetch<PostSearchPageResult>(`/boards/search/${boardId}`, { query });
}
