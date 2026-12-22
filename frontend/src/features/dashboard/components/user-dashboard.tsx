"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useEnabledAddons } from "@/features/addon/hooks/use-addons";
import { DashboardGreeting } from "./dashboard-greeting";
import { DashboardPopups } from "./dashboard-popups";
import { MyTasksCard } from "./my-tasks-card";
import { RecentNoticesCard } from "./recent-notices-card";
import { SummaryCards } from "./summary-cards";
import { WeekScheduleCard } from "./week-schedule-card";

// 사용자 대시보드: 꺼진 애드온의 카드는 만들지 않는다 (그 API도 호출되지 않는다)
// 카드로 구성된 화면이라 루트에 data-page-canvas를 붙여 본문 바탕을 옅은 회색으로 한다 (globals.css)
export function UserDashboard() {
  const { data: addons, isPending } = useEnabledAddons();
  if (isPending) return <DashboardSkeleton />;

  const enabled = addons?.enabled ?? [];
  const approvals = enabled.includes("approvals");
  const leaves = enabled.includes("leaves");
  const reservations = enabled.includes("reservations");
  const projects = enabled.includes("projects");

  const schedule = <WeekScheduleCard reservations={reservations} leaves={leaves} />;

  return (
    <div className="grid gap-6" data-page-canvas>
      <DashboardPopups />
      <DashboardGreeting approvals={approvals} leaves={leaves} projects={projects} />
      <SummaryCards approvals={approvals} leaves={leaves} />
      {/* 왼쪽 넓게(내 할 일), 오른쪽 좁게(일정·공지). 과제 관리가 꺼지면 왼쪽에 일정이 온다. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        {projects ? <MyTasksCard /> : schedule}
        <div className="grid content-start gap-4">
          {projects && schedule}
          <RecentNoticesCard />
        </div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-6" role="status" aria-live="polite" data-page-canvas>
      <div className="space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-8 w-56" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <span className="sr-only">불러오는 중입니다</span>
    </div>
  );
}
