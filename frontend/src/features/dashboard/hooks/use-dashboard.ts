"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { fetchAuditLogs, type AuditLogQuery } from "@/services/api/audit-logs";
import { fetchEvents, fetchRecentNotices, type CalendarRange } from "@/services/api/calendar";
import { fetchAdminReservations, fetchMyReservations } from "@/services/api/reservations";
import { fetchUserStats } from "@/services/api/users";
import { fetchActivePopups } from "@/services/api/popups";

// 대시보드 카드는 카드마다 따로 조회한다. 카드 하나가 실패해도 나머지는 그대로 보인다.
export const dashboardKeys = {
  all: ["dashboard"] as const,
  notices: () => [...dashboardKeys.all, "notices"] as const,
  events: (range: CalendarRange) => [...dashboardKeys.all, "events", range] as const,
  myReservations: (range: CalendarRange) => [...dashboardKeys.all, "my-reservations", range] as const,
  adminReservations: (range: CalendarRange) => [...dashboardKeys.all, "admin-reservations", range] as const,
  userStats: () => [...dashboardKeys.all, "user-stats"] as const,
  auditLogs: (query: AuditLogQuery) => [...dashboardKeys.all, "audit-logs", query] as const,
  popups: () => [...dashboardKeys.all, "popups"] as const,
};

// 그날(KST) 00:00 ~ 다음 날 00:00
export function dayRange(date: string): CalendarRange {
  const start = `${date}T00:00:00+09:00`;
  return { start, end: new Date(Date.parse(start) + 24 * 60 * 60 * 1000).toISOString() };
}

export function todayRange(): CalendarRange & { date: string } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
  return { date, ...dayRange(date) };
}

const TODAY_LABEL = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "long" });

// 인사 영역의 날짜 ("12월 20일 일요일", KST)
export function todayLabel(): string {
  return TODAY_LABEL.format(new Date());
}

// ── "yyyy-MM-dd" 날짜 계산 (시간대와 무관하게 UTC 자정으로 계산한다) ──

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// 0 = 일요일
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// 그 날짜가 속한 주의 일요일
export function weekStartOf(date: string): string {
  return addDays(date, -weekdayOf(date));
}

// to - from (일)
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (24 * 60 * 60 * 1000));
}

// from(KST 00:00)부터 days일
export function daysRange(from: string, days: number): CalendarRange {
  return { start: dayRange(from).start, end: dayRange(addDays(from, days - 1)).end };
}

// 지금 노출 중인 내 팝업 (창 포커스로 다시 받으면 보던 화면 위에 갑자기 뜨므로 끈다)
export function useActivePopups() {
  return useQuery({ queryKey: dashboardKeys.popups(), queryFn: fetchActivePopups, staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false });
}

export function useRecentNotices() {
  return useQuery({ queryKey: dashboardKeys.notices(), queryFn: fetchRecentNotices });
}

export function useRangeEvents(range: CalendarRange) {
  return useQuery({ queryKey: dashboardKeys.events(range), queryFn: () => fetchEvents(range), placeholderData: keepPreviousData });
}

// 기간 안에 시작하는 내 예약 (취소 제외, 시작 시각 순, API 상한 100건)
export function useRangeMyReservations(range: CalendarRange, enabled: boolean) {
  return useQuery({
    queryKey: dashboardKeys.myReservations(range),
    queryFn: () => fetchMyReservations({ from: range.start, to: range.end, status: "RESERVED", order: "asc", take: 100 }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

// 오늘 시작하는 전체 예약 (관리자)
export function useTodayAdminReservations(range: CalendarRange) {
  return useQuery({
    queryKey: dashboardKeys.adminReservations(range),
    queryFn: () => fetchAdminReservations({ from: range.start, to: range.end, status: "RESERVED", order: "asc", take: 6 }),
  });
}

export function useUserStats() {
  return useQuery({ queryKey: dashboardKeys.userStats(), queryFn: fetchUserStats });
}

// 감사 로그 목록 ("더 보기"로 이어서 조회)
export function useAuditLogs(query: AuditLogQuery) {
  return useInfiniteQuery({
    queryKey: dashboardKeys.auditLogs(query),
    queryFn: ({ pageParam }) => fetchAuditLogs({ ...query, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.meta.nextCursor ?? undefined,
  });
}
