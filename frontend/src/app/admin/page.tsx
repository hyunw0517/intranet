import { AdminDashboard } from "@/features/dashboard/components/admin-dashboard";

// 제목은 대시보드 제목 영역(날짜·요약·바로가기)이 그린다. 카드 구성은 관리자 기능·애드온에 따라 달라서 Client Component가 정한다.
export default function AdminHomePage() {
  return <AdminDashboard />;
}
