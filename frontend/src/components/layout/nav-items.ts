import type { LucideIcon } from "lucide-react";
import {
  Building,
  CalendarCheck,
  CalendarClock,
  CalendarRange,
  FileCheck,
  FolderCog,
  FolderKanban,
  LayoutDashboard,
  LayoutList,
  Megaphone,
  Network,
  Plane,
  ScrollText,
  UserCog,
  UserRound,
  Users,
} from "lucide-react";
import { isGuestAllowedPath } from "@/lib/guest-access";
import { hasAdminPermission, type AdminPermissionUser } from "@/lib/admin-permission";
import type { AddonName } from "@/services/api/addons";
import type { AdminPermission } from "@/types/user";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  addon?: AddonName; // 애드온 메뉴: 그 애드온이 켜져 있을 때만 보인다. (GET /common/addons)
  permission?: AdminPermission; // 관리자 메뉴: 그 기능을 가진 ADMIN·SUPER_ADMIN에게만 보인다.
  badge?: "approvals-pending" | "users-pending"; // 메뉴 오른쪽 건수 배지 (사이드바가 종류별 컴포넌트를 그린다)
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// 메뉴는 실제로 구현된 페이지만 등록한다. (기능 작업 시 항목 추가)
export const mainNav: NavGroup[] = [
  {
    label: "업무",
    items: [
      { title: "대시보드", href: "/", icon: LayoutDashboard },
      { title: "조직도", href: "/organization", icon: Network }, // 하위 탭: 조직도 / 사원 검색
      { title: "전자결재", href: "/approvals", icon: FileCheck, addon: "approvals", badge: "approvals-pending" },
      { title: "과제 관리", href: "/projects", icon: FolderKanban, addon: "projects" }, // 하위 탭: 프로젝트 / 내 할 일 / 거래처
      { title: "시설 예약", href: "/reservations", icon: CalendarClock, addon: "reservations" },
    ],
  },
  {
    label: "개인",
    items: [
      { title: "마이페이지", href: "/mypage", icon: UserRound },
      { title: "휴가내역", href: "/leaves", icon: Plane, addon: "leaves" }, // 마이페이지 아래
    ],
  },
];

export const adminNav: NavGroup[] = [
  {
    label: "관리",
    items: [
      { title: "대시보드", href: "/admin", icon: LayoutDashboard },
      { title: "회원 관리", href: "/admin/users", icon: Users, permission: "USERS", badge: "users-pending" },
      { title: "조직 관리", href: "/admin/organization", icon: Network, permission: "ORGANIZATION" },
      { title: "게시판 관리", href: "/admin/boards", icon: LayoutList, permission: "BOARDS" },
      { title: "팝업 관리", href: "/admin/popups", icon: Megaphone, permission: "POPUPS" },
      { title: "결재라인 권한 관리", href: "/admin/approval-managers", icon: UserCog, addon: "approvals", permission: "APPROVAL_LINES" },
      { title: "연차 관리", href: "/admin/leaves", icon: CalendarCheck, addon: "leaves", permission: "LEAVES" },
      { title: "프로젝트 관리", href: "/admin/projects", icon: FolderCog, addon: "projects", permission: "PROJECTS" }, // 삭제된 프로젝트 복구
      { title: "시설 관리", href: "/admin/facilities", icon: Building, addon: "reservations", permission: "FACILITIES" },
      { title: "예약 관리", href: "/admin/reservations", icon: CalendarRange, addon: "reservations", permission: "RESERVATIONS" },
      { title: "감사 로그", href: "/admin/audit", icon: ScrollText, permission: "AUDIT" },
    ],
  },
];

export type ShellVariant = "main" | "admin";

// 아이콘 컴포넌트는 서버에서 props로 넘길 수 없어서, 서버 레이아웃은 variant만 넘긴다.
export const navByVariant: Record<ShellVariant, NavGroup[]> = {
  main: mainNav,
  admin: adminNav,
};

// 꺼진 애드온 메뉴를 뺀다 (목록을 아직 못 받았으면 모두 숨기고, 빈 그룹은 뺀다)
export function filterNavForAddons(nav: NavGroup[], enabled: AddonName[] | undefined): NavGroup[] {
  return nav
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.addon || (enabled ?? []).includes(item.addon)) }))
    .filter((group) => group.items.length > 0);
}

// 지정되지 않은 관리자 기능의 메뉴를 뺀다. (비어 버린 그룹은 제외)
export function filterNavForAdminPermission(nav: NavGroup[], user: AdminPermissionUser | null | undefined): NavGroup[] {
  return nav
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.permission || hasAdminPermission(user, item.permission)) }))
    .filter((group) => group.items.length > 0);
}

// GUEST에게는 접근 가능한 경로(lib/guest-access)의 메뉴만 보여 준다. (비어 버린 그룹은 제외)
export function filterNavForRole(nav: NavGroup[], role: string | undefined): NavGroup[] {
  if (role !== "GUEST") return nav;
  return nav
    .map((group) => ({ ...group, items: group.items.filter((item) => isGuestAllowedPath(item.href)) }))
    .filter((group) => group.items.length > 0);
}
