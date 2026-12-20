"use client";

import Link from "next/link";
import { Plus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApprovalCounts } from "@/features/approval/hooks/use-approvals";
import { useMyTasks } from "@/features/project/hooks/use-projects";
import { useAuth } from "@/providers/auth-provider";
import { todayRange } from "../hooks/use-dashboard";
import { isOverdue } from "./my-tasks-card";

const DATE_LABEL = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "long" });

// 인사 영역: 날짜 · 이름 · 급한 일 요약 · 바로가기 버튼
// 요약과 카드가 같은 queryKey를 써서 요청은 한 번만 나간다.
export function DashboardGreeting({ approvals, leaves, projects }: { approvals: boolean; leaves: boolean; projects: boolean }) {
  const { user } = useAuth();

  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{DATE_LABEL.format(new Date())}</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-[28px]">안녕하세요, {user?.name}님</h1>
        {/* 0건인 문구는 그리지 않고, 두 문구가 모두 있을 때만 사이에 점을 넣는다 */}
        <p className="mt-1 min-h-5 text-sm text-muted-foreground [&>span+span]:before:mx-1.5 [&>span+span]:before:content-['·']">
          {approvals && <PendingSummary />}
          {projects && <OverdueSummary />}
        </p>
      </div>
      {(approvals || leaves) && (
        <div className="flex gap-2">
          {leaves && (
            <Button variant="outline" asChild>
              <Link href="/approvals/new?type=leave">
                <Send aria-hidden />
                휴가 신청
              </Link>
            </Button>
          )}
          {approvals && (
            <Button asChild>
              <Link href="/approvals/new">
                <Plus aria-hidden />
                결재 작성
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// 애드온이 꺼지면 이 컴포넌트를 만들지 않으므로 그 API도 부르지 않는다.
function PendingSummary() {
  const { data } = useApprovalCounts();
  if (!data?.pending) return null;
  return <span>결재 대기 {data.pending}건</span>;
}

function OverdueSummary() {
  const { data } = useMyTasks();
  const today = todayRange().date;
  const overdue = data?.filter((task) => isOverdue(task, today)).length ?? 0;
  if (!overdue) return null;
  return <span>기한이 지난 과제 {overdue}건</span>;
}
