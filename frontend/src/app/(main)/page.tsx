import { UserDashboard } from "@/features/dashboard/components/user-dashboard";

// 제목은 대시보드 인사 영역(이름·날짜)이 대신한다. 카드 구성은 켜진 애드온에 따라 달라서 Client Component가 정한다.
export default function DashboardPage() {
  return <UserDashboard />;
}
