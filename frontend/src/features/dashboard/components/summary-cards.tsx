"use client";

import { Clock, FileCheck, FilePen, Plane } from "lucide-react";
import { useApprovalCounts } from "@/features/approval/hooks/use-approvals";
import { useMyLeaveSummary } from "@/features/leave/hooks/use-leaves";
import { cn } from "@/lib/utils";
import { todayRange } from "../hooks/use-dashboard";
import { StatTile } from "./dashboard-card";

// 카드 수(켜진 애드온)에 맞춘 열 수. Tailwind가 찾을 수 있게 클래스를 통째로 적는다.
const COLUMNS: Record<number, string> = {
  1: "sm:grid-cols-2 lg:grid-cols-4",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
};

// 요약 카드: 결재 3개(결재 애드온) + 남은 연차(휴가 옵션). 결재 대기만 강조한다.
export function SummaryCards({ approvals, leaves }: { approvals: boolean; leaves: boolean }) {
  const count = (approvals ? 3 : 0) + (leaves ? 1 : 0);
  if (count === 0) return null;

  return (
    <div className={cn("grid grid-cols-1 gap-3", COLUMNS[count])}>
      {approvals && <ApprovalTiles />}
      {leaves && <LeaveTile />}
    </div>
  );
}

function ApprovalTiles() {
  const { data, isLoading, error, refetch } = useApprovalCounts();
  const onRetry = () => void refetch();
  return (
    <>
      {/* 처리할 문서가 있을 때만 강조한다 */}
      <StatTile
        label="결재 대기"
        value={data?.pending}
        unit="건"
        href="/approvals?box=pending"
        icon={FileCheck}
        description={data?.pending === 0 ? "처리할 문서 없음" : "처리할 문서 확인"}
        highlight={!!data?.pending}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
      />
      <StatTile
        label="진행 중인 내 문서"
        value={data?.mine}
        unit="건"
        href="/approvals?box=mine"
        icon={Clock}
        description="결재 진행 상황 보기"
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
      />
      <StatTile
        label="임시저장"
        value={data?.drafts}
        unit="건"
        href="/approvals?box=drafts"
        icon={FilePen}
        tone="warning"
        description={data?.drafts ? "이어서 작성하기" : "작성 중인 문서 없음"}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
      />
    </>
  );
}

function LeaveTile() {
  // 연도도 KST 기준 (브라우저 시간대가 달라도 연말·연초에 다른 해를 보지 않게)
  const { data, isLoading, error, refetch } = useMyLeaveSummary(Number(todayRange().date.slice(0, 4)));
  const granted = data?.grantedDays ?? 0;
  return (
    <StatTile
      label="남은 연차"
      value={data?.remainingDays}
      unit="일"
      href="/leaves"
      icon={Plane}
      tone="ok"
      progress={data && granted > 0 ? data.remainingDays / granted : undefined}
      description={data ? (granted > 0 ? `${granted}일 중 남음` : "부여된 연차 없음") : undefined}
      isLoading={isLoading}
      error={error}
      onRetry={() => void refetch()}
    />
  );
}
