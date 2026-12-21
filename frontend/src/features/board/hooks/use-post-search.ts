"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchBoardPostSearch, fetchPostSearch } from "@/services/api/post-search";
import { postKeys } from "./use-posts";

// 통합검색 queryKey (postKeys.all 아래 → 게시판 설정이 바뀌면 함께 무효화)
export const postSearchKeys = {
  all: [...postKeys.all, "search"] as const,
  groups: (q: string) => [...postSearchKeys.all, "groups", q] as const,
  board: (boardId: number, q: string, page: number) => [...postSearchKeys.all, "board", boardId, q, page] as const,
};

// 게시판별 묶음 (검색어가 없으면 요청하지 않는다)
export function usePostSearch(q: string) {
  return useQuery({
    queryKey: postSearchKeys.groups(q),
    queryFn: () => fetchPostSearch(q),
    enabled: q.length > 0,
  });
}

// [더보기]: 게시판 하나의 결과 페이지 - 페이지를 넘기는 동안 이전 목록을 유지한다.
export function useBoardPostSearch(boardId: number, q: string, page: number) {
  return useQuery({
    queryKey: postSearchKeys.board(boardId, q, page),
    queryFn: () => fetchBoardPostSearch(boardId, { q, page }),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
  });
}
