"use client";

import { SidebarMenuBadge } from "@/components/ui/sidebar";
import { useApprovalCounts } from "../hooks/use-approvals";

// 사이드바 [전자결재] 옆 결재 대기 건수 (0건이면 숨김). 대시보드 카드와 같은 queryKey라 요청은 한 번이다.
export function ApprovalPendingBadge() {
  const { data } = useApprovalCounts();
  if (!data?.pending) return null;
  return (
    <SidebarMenuBadge className="rounded-full bg-sidebar-primary/15 text-sidebar-primary peer-hover/menu-button:text-sidebar-primary peer-data-active/menu-button:text-sidebar-primary">
      <span className="sr-only">결재 대기 </span>
      {data.pending > 99 ? "99+" : data.pending}
    </SidebarMenuBadge>
  );
}
