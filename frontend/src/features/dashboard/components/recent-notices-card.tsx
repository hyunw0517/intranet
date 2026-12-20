"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { toKstParts } from "@/lib/format";
import { useRecentNotices } from "../hooks/use-dashboard";
import { CardEmpty, CardState, DashboardCard, ListSkeleton } from "./dashboard-card";

// 최근 공지 5건 (읽을 수 있는 공지 게시판을 합친 최신 글). 상단 고정 글은 "필독"으로 표시한다.
export function RecentNoticesCard() {
  const { data, isLoading, error, refetch } = useRecentNotices();
  // 공지가 한 게시판에서만 왔을 때만 "공지사항 →"으로 그 게시판에 보낸다. (여러 게시판이면 갈 곳이 하나가 아니다)
  const boardIds = new Set(data?.map((notice) => notice.boardId));
  const boardHref = boardIds.size === 1 ? `/boards/${[...boardIds][0]}` : undefined;

  return (
    <DashboardCard title="최근 공지" href={boardHref} linkLabel="공지사항">
      <CardState isLoading={isLoading} error={error} onRetry={() => void refetch()} skeleton={<ListSkeleton rows={3} />}>
        {data?.length === 0 ? (
          <CardEmpty message="등록된 공지가 없습니다." />
        ) : (
          <ul className="divide-y">
            {data?.map((notice) => (
              <li key={notice.id}>
                <Link
                  href={`/boards/${notice.boardId}/posts/${notice.id}`}
                  className="-mx-2 flex items-center gap-2 rounded-md px-2 py-2.5 hover:bg-muted/50"
                >
                  {notice.isPinned && <Badge variant="destructive">필독</Badge>}
                  <span className="min-w-0 flex-1 truncate">{notice.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {toKstParts(notice.createdAt).date.slice(5).replace("-", ".")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardState>
    </DashboardCard>
  );
}
