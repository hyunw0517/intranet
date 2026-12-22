"use client";

import Link from "next/link";
import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/data-state";
import { PaginationBar } from "@/components/common/pagination-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getErrorMessage } from "@/lib/error-message";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deletePopup } from "@/services/api/popups";
import { POPUP_STATUS_LABEL, popupStatus, type AdminPopup } from "@/types/popup";
import { useAdminPopupMutation, useAdminPopups } from "../../hooks/use-admin-popups";

// 노출 대상 표시: 없으면 전체, 삭제된 부서는 표시
export function describePopupTarget(popup: Pick<AdminPopup, "departments">) {
  if (popup.departments.length === 0) return "전체";
  return popup.departments.map((d) => (d.deleted ? `${d.name}(삭제된 부서)` : d.name)).join(", ");
}

// 팝업 목록 (최근 등록순)
export function PopupListView() {
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<AdminPopup | null>(null);
  const { data, isPending, isError, error, refetch, isPlaceholderData } = useAdminPopups(page);
  const remove = useAdminPopupMutation(deletePopup);

  const runDelete = () => {
    if (!target) return;
    remove.mutate(target.id, {
      onSuccess: () => {
        toast.success("팝업을 삭제했습니다.");
        setTarget(null);
        // 마지막 페이지의 마지막 행을 지우면 앞 페이지로
        if (data && data.data.length === 1 && page > 1) setPage(page - 1);
      },
      onError: (e) => {
        toast.error(getErrorMessage(e));
        setTarget(null);
      },
    });
  };

  if (isPending) return <LoadingState />;
  if (isError) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (data.data.length === 0) return <EmptyState message="등록된 팝업이 없습니다." />;

  return (
    <div className={cn("grid gap-3", isPlaceholderData && "opacity-60 transition-opacity")}>
      <div className="overflow-x-auto rounded-lg border">
        <Table className="min-w-[44rem]">
          <TableHeader>
            <TableRow>
              <TableHead>제목</TableHead>
              <TableHead>기간</TableHead>
              <TableHead>대상</TableHead>
              <TableHead>상태</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">관리</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.data.map((p) => {
              const status = popupStatus(p);
              return (
                <TableRow key={p.id}>
                  <TableCell className="max-w-64 truncate font-medium">
                    <Link href={`/admin/popups/${p.id}`} className="hover:underline">
                      {p.title}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {formatDateTime(p.startAt)} ~ {formatDateTime(p.endAt)}
                  </TableCell>
                  <TableCell className="max-w-56 truncate">{describePopupTarget(p)}</TableCell>
                  <TableCell>
                    <Badge variant={status === "active" ? "default" : status === "scheduled" ? "outline" : "secondary"}>
                      {POPUP_STATUS_LABEL[status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`${p.title} 관리`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/popups/${p.id}`}>수정</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onSelect={() => setTarget(p)}>
                          삭제
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <PaginationBar meta={data.meta} onPageChange={setPage} />

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="팝업 삭제"
        description={`"${target?.title ?? ""}" 팝업을 삭제합니다. 대시보드에서 바로 내려갑니다.`}
        confirmLabel="삭제"
        destructive
        pending={remove.isPending}
        onConfirm={runDelete}
      />
    </div>
  );
}
