"use client";

import { SidebarMenuBadge } from "@/components/ui/sidebar";
import { useUserStats } from "../hooks/use-dashboard";

// 관리자 사이드바 [회원 관리] 옆 가입 승인 대기 수 (0명이면 숨김). 관리자 대시보드 카드와 같은 queryKey라 요청은 한 번이다.
// 회원 관리 메뉴는 USERS 기능이 있는 관리자에게만 보이므로 그때만 조회된다.
export function UsersPendingBadge() {
  const { data } = useUserStats();
  if (!data?.pending) return null;
  return (
    <SidebarMenuBadge className="rounded-full bg-sidebar-primary/15 text-sidebar-primary peer-hover/menu-button:text-sidebar-primary peer-data-active/menu-button:text-sidebar-primary">
      <span className="sr-only">가입 승인 대기 </span>
      {data.pending > 99 ? "99+" : data.pending}
    </SidebarMenuBadge>
  );
}
