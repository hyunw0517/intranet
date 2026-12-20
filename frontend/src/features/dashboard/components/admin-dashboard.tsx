"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, CalendarX2, Lock, LogIn, LogOut, ScrollText, ShieldAlert, UserCheck, UserPlus, UserX, type LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/common/data-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEnabledAddons } from "@/features/addon/hooks/use-addons";
import { SalesExpenseChart } from "@/features/project/components/charts-lazy";
import { useProjectStats } from "@/features/project/hooks/use-projects";
import { hasAdminPermission } from "@/lib/admin-permission";
import { toKstParts } from "@/lib/format";
import { useAuth } from "@/providers/auth-provider";
import { AUDIT_ACTION_LABEL, type AuditActionType } from "@/types/audit";
import { formatAmount } from "@/types/project";
import { todayLabel, todayRange, useAuditLogs, useTodayAdminReservations, useUserStats } from "../hooks/use-dashboard";
import { CardEmpty, CardState, DashboardCard, ListSkeleton, StatTile } from "./dashboard-card";

const RECENT_AUDIT_COUNT = 5;

// 관리자 대시보드: 카드마다 그 기능을 가진 관리자에게만 보인다
// 카드로 구성된 화면이라 루트에 data-page-canvas를 붙여 본문 바탕을 옅은 회색으로 한다 (globals.css)
export function AdminDashboard() {
  const { user } = useAuth();
  const { data: addons, isPending } = useEnabledAddons();
  if (isPending) return <AdminDashboardSkeleton />;

  const enabled = addons?.enabled ?? [];
  const users = hasAdminPermission(user, "USERS");
  const reservations = enabled.includes("reservations") && hasAdminPermission(user, "RESERVATIONS");
  const projects = enabled.includes("projects") && hasAdminPermission(user, "PROJECTS");
  const audit = hasAdminPermission(user, "AUDIT");

  if (user?.role === "ADMIN" && (user.adminPermissions ?? []).length === 0) {
    return (
      <div className="grid gap-6" data-page-canvas>
        <AdminHeader users={false} audit={false} />
        <EmptyState message="지정된 관리자 기능이 없습니다. 슈퍼관리자에게 필요한 기능을 요청하세요." />
      </div>
    );
  }

  return (
    <div className="grid gap-6" data-page-canvas>
      <AdminHeader users={users} audit={audit} />
      {users && <UserStatTiles />}
      {projects && <ProjectStatCards />}
      {(reservations || audit) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {reservations && <TodayReservationsCard />}
          {audit && <RecentAuditCard />}
        </div>
      )}
      {!users && !reservations && !projects && !audit && <EmptyState message="왼쪽 메뉴에서 관리 화면을 선택하세요." />}
    </div>
  );
}

// 제목 영역: 날짜 · 관리자 / 회원 현황 요약(0명 생략) / 바로가기
function AdminHeader({ users, audit }: { users: boolean; audit: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{todayLabel()} · 관리자</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-[28px]">관리자 대시보드</h1>
        <p className="mt-1 min-h-5 text-sm text-muted-foreground [&>span+span]:before:mx-1.5 [&>span+span]:before:content-['·']">
          {users && <UserSummary />}
        </p>
      </div>
      {(users || audit) && (
        <div className="flex gap-2">
          {audit && (
            <Button variant="outline" asChild>
              <Link href="/admin/audit">
                <ScrollText aria-hidden />
                감사 로그
              </Link>
            </Button>
          )}
          {users && (
            <Button asChild>
              <Link href="/admin/users?role=GUEST">
                <UserPlus aria-hidden />
                가입 승인 관리
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// 회원 현황 요약 (요약 카드와 같은 queryKey라 요청은 한 번)
function UserSummary() {
  const { data } = useUserStats();
  if (!data) return null;
  return (
    <>
      {data.pending > 0 && <span>가입 승인 대기 {data.pending}명</span>}
      <span>재직 회원 {data.active}명</span>
    </>
  );
}

function UserStatTiles() {
  const { data, isLoading, error, refetch } = useUserStats();
  const state = { isLoading, error, onRetry: () => void refetch() };
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {/* 처리할 요청이 있을 때만 강조한다 */}
      <StatTile
        label="가입 승인 대기"
        value={data?.pending}
        unit="명"
        href="/admin/users?role=GUEST"
        icon={UserPlus}
        description={data?.pending === 0 ? "승인할 요청 없음" : "승인 요청 확인"}
        highlight={!!data?.pending}
        {...state}
      />
      <StatTile label="재직 회원" value={data?.active} unit="명" href="/admin/users?status=ACTIVE" icon={UserCheck} description="활성화된 임직원" {...state} />
      <StatTile label="비활성 회원" value={data?.inactive} unit="명" href="/admin/users?status=INACTIVE" icon={UserX} tone="warning" description="비활성 계정 관리" {...state} />
      <StatTile
        label="로그인 잠금"
        value={data?.locked}
        unit="명"
        href="/admin/users"
        icon={Lock}
        tone={data?.locked ? "warning" : "ok"}
        // 잠긴 회원만 거르는 목록 필터가 없어 해제 위치(회원 상세)를 안내한다
        description={data?.locked === 0 ? "잠긴 계정 없음" : "회원 상세에서 해제"}
        {...state}
      />
    </div>
  );
}

type ChartRange = "6" | "12";

// 왼쪽 넓게: 월별 매출·지출 / 오른쪽 좁게: 거래처별 매출 순위
function ProjectStatCards() {
  const { data, isLoading, error, refetch } = useProjectStats({});
  const [range, setRange] = useState<ChartRange>("12");
  const retry = () => void refetch();

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
      {/* 기간 탭(제목 오른쪽)과 그래프(본문)가 떨어져 있어 Tabs가 카드 전체를 감싼다 (탭과 내용의 aria 연결) */}
      <Tabs value={range} onValueChange={(value) => setRange(value as ChartRange)} className="gap-0">
        <DashboardCard
          title="월별 매출 및 지출"
          className="h-full"
          actions={
            <TabsList aria-label="기간">
              <TabsTrigger value="6">6개월</TabsTrigger>
              <TabsTrigger value="12">12개월</TabsTrigger>
            </TabsList>
          }
        >
          <TabsContent value={range} className="flex flex-col">
            <CardState isLoading={isLoading} error={error} onRetry={retry} skeleton={<Skeleton className="h-64" />}>
              {data && <SalesExpenseChart sales={data.monthlySales} expenses={data.monthlyExpenses} months={Number(range)} />}
            </CardState>
          </TabsContent>
        </DashboardCard>
      </Tabs>
      {/* 월별 그래프와 달리 기간 합계라서 기간을 함께 적는다 */}
      <DashboardCard title="거래처별 매출 순위" href="/admin/projects" linkLabel="프로젝트 관리">
        <p className="-mt-2 mb-2 text-xs text-muted-foreground">최근 12개월 청구 합계</p>
        <CardState isLoading={isLoading} error={error} onRetry={retry} skeleton={<ListSkeleton rows={5} />}>
          {data && <TopClientsList clients={data.topClients} />}
        </CardState>
      </DashboardCard>
    </div>
  );
}

const compactAmount = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1 });

// 순위 목록: 1위 금액을 기준으로 막대 길이를 정한다
function TopClientsList({ clients }: { clients: { clientId: number; name: string; amount: string }[] }) {
  if (clients.length === 0) return <CardEmpty message="최근 12개월 동안 청구한 매출이 없습니다." />;
  const max = Math.max(...clients.map((c) => Number(c.amount)), 1);

  return (
    <ol className="grid gap-2.5">
      {clients.map((client, index) => (
        <li key={client.clientId} className="flex items-center gap-3">
          <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{client.name}</p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary" style={{ width: `${(Number(client.amount) / max) * 100}%` }} />
            </div>
          </div>
          {/* 비교하기 쉽게 줄인 표기, 정확한 금액은 마우스를 올리면 */}
          <span className="shrink-0 text-sm font-medium tabular-nums" title={formatAmount(client.amount)}>
            {compactAmount.format(Number(client.amount))}
          </span>
        </li>
      ))}
    </ol>
  );
}

function TodayReservationsCard() {
  const { data, isLoading, error, refetch } = useTodayAdminReservations(todayRange());

  return (
    <DashboardCard title="오늘 예약" count={data?.meta.total} href="/admin/reservations" linkLabel="예약 관리">
      <CardState isLoading={isLoading} error={error} onRetry={() => void refetch()} skeleton={<ListSkeleton rows={3} />}>
        {data?.meta.total === 0 ? (
          <div className="flex items-start gap-3 rounded-md bg-muted/60 p-3">
            <CalendarX2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium">오늘 등록된 예약이 없습니다</p>
              <p className="mt-0.5 text-xs text-muted-foreground">다른 날짜의 예약은 [예약 관리]에서 확인할 수 있습니다.</p>
            </div>
          </div>
        ) : (
          <ul className="divide-y">
            {data?.data.map((reservation) => (
              <li key={reservation.id} className="flex items-center gap-3 py-2.5">
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {toKstParts(reservation.startAt).time}~{toKstParts(reservation.endAt).time}
                </span>
                <span className="min-w-0 flex-1 truncate">{reservation.facility.name}</span>
                <span className="max-w-24 shrink-0 truncate text-xs text-muted-foreground">{reservation.user.name}</span>
              </li>
            ))}
          </ul>
        )}
      </CardState>
    </DashboardCard>
  );
}

// 행동별 아이콘 (나머지는 일반 활동 아이콘)
const AUDIT_ICON: Partial<Record<AuditActionType, LucideIcon>> = {
  LOGIN: LogIn,
  LOGOUT: LogOut,
  LOGIN_FAILED: ShieldAlert,
  LOGIN_LOCKED: Lock,
  TOKEN_REUSE: ShieldAlert,
};

function RecentAuditCard() {
  const { data, isLoading, error, refetch } = useAuditLogs({ take: RECENT_AUDIT_COUNT });
  const logs = data?.pages[0]?.data ?? [];

  return (
    <DashboardCard title="최근 관리 활동" href="/admin/audit" linkLabel="감사 로그">
      <CardState isLoading={isLoading} error={error} onRetry={() => void refetch()} skeleton={<ListSkeleton rows={4} />}>
        {logs.length === 0 ? (
          <CardEmpty message="기록된 활동이 없습니다." />
        ) : (
          <ul className="divide-y">
            {logs.map((log) => {
              const Icon = AUDIT_ICON[log.actionType] ?? Activity;
              const at = toKstParts(log.createdAt);
              return (
                <li key={log.id}>
                  <Link href="/admin/audit" className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-muted/50">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                      <Icon className="size-4 text-muted-foreground" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{AUDIT_ACTION_LABEL[log.actionType]}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {log.actor?.name ?? "작업자 없음"}
                        {log.content ? ` · ${log.content}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {at.date.slice(5).replace("-", ".")} {at.time}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardState>
    </DashboardCard>
  );
}

function AdminDashboardSkeleton() {
  return (
    <div className="grid gap-6" role="status" aria-live="polite" data-page-canvas>
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-56" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <span className="sr-only">불러오는 중입니다</span>
    </div>
  );
}
