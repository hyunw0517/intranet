"use client";

import { useEnabledAddons } from "@/features/addon/hooks/use-addons";
import { useAuth } from "@/providers/auth-provider";
import { filterNavForAddons, filterNavForAdminPermission, filterNavForRole, navByVariant, type ShellVariant } from "./nav-items";

// 지금 사용자에게 보이는 고정 메뉴 (역할 → 애드온 → 관리자 기능 순으로 거른다)
// 사이드바와 메뉴 검색이 같은 결과를 쓰도록 한 곳에 둔다.
export function useVisibleNav(variant: ShellVariant) {
  const { user } = useAuth();
  // 애드온 목록은 GUEST에게 403이라 승인된 회원만 조회한다. (GUEST 메뉴에는 애드온이 없다)
  const { data: addons } = useEnabledAddons(!!user && user.role !== "GUEST");
  return filterNavForAdminPermission(filterNavForAddons(filterNavForRole(navByVariant[variant], user?.role), addons?.enabled), user);
}
