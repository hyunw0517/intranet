import { AdminPermissionGate } from "@/features/auth/guards/role-gate";

// 팝업 관리 - POPUPS 기능을 가진 관리자만
export default function AdminPopupsLayout({ children }: LayoutProps<"/admin/popups">) {
  return <AdminPermissionGate permission="POPUPS">{children}</AdminPermissionGate>;
}
