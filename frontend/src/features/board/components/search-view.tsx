"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Lock, Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/data-state";
import { PaginationBar } from "@/components/common/pagination-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatListDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ApiError } from "@/services/api-client";
import { SEARCH_QUERY_MAX, SEARCH_QUERY_MIN } from "@/services/api/post-search";
import type { PostSearchBoard, PostSearchItem } from "@/types/post";
import { useBoardPostSearch, usePostSearch } from "../hooks/use-post-search";
import { searchHref } from "../search-href";
import { PostAuthorLabel } from "./post-author";

// 통합검색 결과 (게시판 글)
// - ?q= : 게시판별 묶음 (게시판마다 최신 5개, 더 있으면 [더보기])
// - ?q=&board= : [더보기] - 그 게시판의 결과만 페이지로
// 검색어·게시판·페이지를 URL에 두어 상세에서 뒤로 가기·새로고침해도 결과가 유지된다.
export function SearchView() {
  const searchParams = useSearchParams();
  const q = (searchParams.get("q") ?? "").trim();
  const boardParam = searchParams.get("board");
  const boardId = toPositiveInt(boardParam);
  const page = toPositiveInt(searchParams.get("page")) ?? 1;
  const validQuery = q.length >= SEARCH_QUERY_MIN;

  return (
    <div className="grid gap-6">
      {/* URL이 바뀌면 key로 다시 마운트되어 입력값이 URL과 맞춰진다. */}
      <SearchForm key={q} initialQuery={q} />
      {!validQuery ? (
        <EmptyState message={q ? `검색어를 ${SEARCH_QUERY_MIN}자 이상 입력하세요.` : "검색어를 입력하세요."} />
      ) : boardParam !== null ? (
        // 주소를 직접 고쳐 숫자가 아닌 게시판이 오면 서버에 묻지 않는다. (서버는 400이라 일반 오류 화면이 된다)
        boardId ? <BoardResults q={q} boardId={boardId} page={page} /> : <EmptyState message={UNSEARCHABLE_BOARD} />
      ) : (
        <GroupResults q={q} />
      )}
    </div>
  );
}

const UNSEARCHABLE_BOARD = "검색할 수 없는 게시판입니다.";

// URL 쿼리 → 양의 정수 (없거나 1.5·abc 같은 값이면 null)
function toPositiveInt(value: string | null) {
  const n = Number(value);
  return value && Number.isInteger(n) && n > 0 ? n : null;
}

function SearchForm({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    router.push(searchHref(q.trim()));
  };

  return (
    <form onSubmit={handleSubmit} role="search" className="flex gap-2">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        maxLength={SEARCH_QUERY_MAX}
        placeholder="제목·내용·작성자"
        aria-label="검색어"
        className="min-w-0 flex-1 sm:w-80 sm:flex-none"
      />
      <Button type="submit" variant="outline" className="shrink-0">
        <Search aria-hidden />
        검색
      </Button>
    </form>
  );
}

// 게시판별 묶음
function GroupResults({ q }: { q: string }) {
  const { data, isPending, isError, error, refetch } = usePostSearch(q);

  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (data.groups.length === 0) return <EmptyState message="검색 결과가 없습니다." />;

  const total = data.groups.reduce((sum, g) => sum + g.total, 0);

  return (
    <div className="grid gap-8">
      <p className="text-sm text-muted-foreground" aria-live="polite">
        게시판 {data.groups.length}곳에서 {total.toLocaleString()}건
      </p>
      {data.groups.map((group) => (
        <section key={group.board.id} aria-labelledby={`search-board-${group.board.id}`} className="grid gap-3">
          <div className="flex items-end justify-between gap-3">
            <BoardHeading id={`search-board-${group.board.id}`} board={group.board} total={group.total} />
            {group.total > group.posts.length && (
              <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0 text-muted-foreground">
                <Link href={searchHref(q, group.board.id)}>
                  더보기
                  <ChevronRight aria-hidden />
                </Link>
              </Button>
            )}
          </div>
          <SearchResultList board={group.board} posts={group.posts} />
        </section>
      ))}
    </div>
  );
}

// [더보기]: 게시판 하나의 결과 페이지
function BoardResults({ q, boardId, page }: { q: string; boardId: number; page: number }) {
  const router = useRouter();
  const { data, isPending, isError, error, refetch, isFetching } = useBoardPostSearch(boardId, q, page);

  const backLink = (
    <Button asChild variant="ghost" size="sm" className="w-fit -ml-2 text-muted-foreground">
      <Link href={searchHref(q)}>
        <ChevronLeft aria-hidden />
        전체 검색 결과
      </Link>
    </Button>
  );

  // 실패해도 전체 결과로 돌아갈 수 있게 링크는 항상 보인다.
  let body: React.ReactNode;
  if (isPending) body = <LoadingState />;
  else if (isError) {
    body =
      error instanceof ApiError && error.status === 404 ? (
        <EmptyState message={UNSEARCHABLE_BOARD} />
      ) : (
        <ErrorState error={error} onRetry={() => refetch()} />
      );
  } else {
    body = (
      <>
        <BoardHeading board={data.board} total={data.meta.total} />
        {data.data.length === 0 ? (
          <EmptyState message="검색 결과가 없습니다." />
        ) : (
          <div className={cn(isFetching && "opacity-60 transition-opacity")}>
            <SearchResultList board={data.board} posts={data.data} />
          </div>
        )}
        {data.meta.total > 0 && (
          <PaginationBar
            meta={data.meta}
            onPageChange={(next) => router.replace(searchHref(q, boardId, next), { scroll: false })}
          />
        )}
      </>
    );
  }

  return (
    <div className="grid gap-3">
      {backLink}
      {body}
    </div>
  );
}

// 묶음 제목: "카테고리 · 게시판 이름" + 건수
function BoardHeading({ id, board, total }: { id?: string; board: PostSearchBoard; total: number }) {
  return (
    <h2 id={id} className="min-w-0 font-semibold">
      {board.categoryName && <span className="font-normal text-muted-foreground">{board.categoryName} · </span>}
      {board.name}
      <span className="ml-2 text-sm font-normal tabular-nums text-muted-foreground">{total.toLocaleString()}건</span>
    </h2>
  );
}

// 결과 목록: 제목 / 본문 미리보기 / 작성자·작성일 (행 전체가 상세 링크)
function SearchResultList({ board, posts }: { board: PostSearchBoard; posts: PostSearchItem[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
      {posts.map((post) => (
        <li key={post.id}>
          <Link
            href={`/boards/${board.id}/posts/${post.id}`}
            className="grid gap-1 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {post.isSecret && <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="비밀글" />}
              <span className="truncate font-medium">{post.title}</span>
            </span>
            {post.snippet && <span className="line-clamp-2 text-sm break-all text-muted-foreground">{post.snippet}</span>}
            <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              <PostAuthorLabel
                author={post.author}
                departmentName={post.authorDepartmentName}
                positionName={post.authorPositionName}
                isAnonymous={board.isAnonymous}
                className="truncate"
              />
              <time dateTime={post.createdAt} className="tabular-nums">
                {formatListDate(post.createdAt)}
              </time>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
