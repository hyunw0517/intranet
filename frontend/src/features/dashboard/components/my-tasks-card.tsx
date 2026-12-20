"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMyTasks } from "@/features/project/hooks/use-projects";
import { cn } from "@/lib/utils";
import { TASK_STATUS_LABEL, type MyTask } from "@/types/project";
import { daysBetween, todayRange } from "../hooks/use-dashboard";
import { CardEmpty, CardState, DashboardCard, ListSkeleton } from "./dashboard-card";

const MAX_TASKS = 6;

type TaskFilter = "all" | "overdue" | "progress";

const EMPTY_MESSAGE: Record<TaskFilter, string> = {
  all: "담당한 미완료 과제가 없습니다.",
  overdue: "기한이 지난 과제가 없습니다.",
  progress: "진행 중인 과제가 없습니다.",
};

// 마감일(DATE)이 오늘보다 앞이면 기한 초과. 오늘 마감은 아직 초과가 아니다.
export function isOverdue(task: MyTask, today: string): boolean {
  const due = task.dueDate?.slice(0, 10);
  return !!due && due < today;
}

// 내 할 일: GET /projects/my-tasks가 미완료 과제를 모두 주므로 탭별 개수는 화면에서 센다.
export function MyTasksCard() {
  const { data, isLoading, error, refetch } = useMyTasks();
  const [filter, setFilter] = useState<TaskFilter>("all");
  const today = todayRange().date;

  const tasks = data ?? [];
  const byFilter: Record<TaskFilter, MyTask[]> = {
    all: tasks,
    overdue: tasks.filter((task) => isOverdue(task, today)),
    progress: tasks.filter((task) => task.status === "IN_PROGRESS"),
  };
  const shown = byFilter[filter];

  return (
    <DashboardCard title="내 할 일" count={data?.length} href="/projects/my-tasks" className="h-full">
      <Tabs value={filter} onValueChange={(value) => setFilter(value as TaskFilter)} className="flex-1">
        <TabsList>
          <TabsTrigger value="all">전체 {byFilter.all.length}</TabsTrigger>
          <TabsTrigger value="overdue">기한 초과 {byFilter.overdue.length}</TabsTrigger>
          <TabsTrigger value="progress">진행 {byFilter.progress.length}</TabsTrigger>
        </TabsList>
        {/* 세 탭이 같은 목록 모양이라 고른 탭의 내용 하나만 그린다 */}
        <TabsContent value={filter} className="flex flex-col">
          <CardState isLoading={isLoading} error={error} onRetry={() => void refetch()} skeleton={<ListSkeleton rows={5} />}>
            {shown.length === 0 ? (
              <CardEmpty message={EMPTY_MESSAGE[filter]} />
            ) : (
              <ul className="divide-y">
                {shown.slice(0, MAX_TASKS).map((task) => (
                  <li key={task.id}>
                    <Link
                      href={`/projects/${task.project.id}?task=${task.id}`}
                      className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-muted/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{task.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{task.project.name}</span>
                      </span>
                      <Badge
                        variant="secondary"
                        className={cn(task.status === "IN_PROGRESS" && "bg-primary/10 text-primary")}
                      >
                        {TASK_STATUS_LABEL[task.status]}
                      </Badge>
                      <DueLabel dueDate={task.dueDate} today={today} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardState>
        </TabsContent>
      </Tabs>
    </DashboardCard>
  );
}

// 지난 마감: "N일 지남"(빨강) / 남은 마감: "MM.DD · D-N"
function DueLabel({ dueDate, today }: { dueDate: string | null; today: string }) {
  const due = dueDate?.slice(0, 10);
  const base = "w-24 shrink-0 text-right text-xs tabular-nums";
  if (!due) return <span className={cn(base, "text-muted-foreground")}>기한 없음</span>;

  const left = daysBetween(today, due);
  if (left < 0) return <span className={cn(base, "font-medium text-destructive")}>{-left}일 지남</span>;
  return (
    <span className={cn(base, "text-muted-foreground")}>
      {due.slice(5).replace("-", ".")} · {left === 0 ? "D-Day" : `D-${left}`}
    </span>
  );
}
