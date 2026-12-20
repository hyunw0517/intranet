"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarX2, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLeaveCalendar } from "@/features/leave/hooks/use-leaves";
import { useHolidayMap } from "@/hooks/use-holidays";
import { dayColor, eventDateSpan, weekdayColor } from "@/lib/calendar-month";
import { toKstParts } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LeaveCalendarDay } from "@/types/leave";
import {
  addDays,
  daysRange,
  todayRange,
  useRangeEvents,
  useRangeMyReservations,
  weekdayOf,
  weekStartOf,
} from "../hooks/use-dashboard";
import { CardState, DashboardCard, ListSkeleton } from "./dashboard-card";
import { ScheduleCalendar } from "./schedule-calendar";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
// 통합 캘린더 API의 최대 조회 기간. 주 시작일부터 이만큼 받아 주간 점과 "다음 일정"을 함께 구한다.
const WINDOW_DAYS = 62;

type ScheduleTab = "week" | "month";

// 일정 하나 (캘린더 게시판 일정 또는 내 시설 예약). from~to는 걸친 KST 날짜.
interface ScheduleItem {
  key: string;
  from: string;
  to: string;
  allDay: boolean;
  startTime: string; // 첫날의 시작 시각
  title: string;
  meta: string;
  href: string;
}

const monthDay = (date: string) => date.slice(5).replace("-", ".");

// 일정 카드: [주간]은 일~토 7칸 + 고른 날의 일정, [월간]은 날짜를 고르는 월 달력
export function WeekScheduleCard({ reservations, leaves }: { reservations: boolean; leaves: boolean }) {
  const today = todayRange().date;
  const [tab, setTab] = useState<ScheduleTab>("week");
  const [selected, setSelected] = useState(today);
  const isToday = selected === today;
  const [, month, day] = selected.split("-").map(Number);

  const selectDate = (date: string) => {
    setSelected(date);
    setTab("week");
  };

  // 탭 목록(제목 오른쪽)과 내용(카드 본문)이 떨어져 있어 Tabs가 카드 전체를 감싼다. (탭과 내용의 aria 연결)
  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as ScheduleTab)} className="gap-0">
      <DashboardCard
        title={`${isToday ? "오늘" : `${month}월 ${day}일`} 일정`}
        actions={
          <TabsList>
            <TabsTrigger value="week">주간</TabsTrigger>
            <TabsTrigger value="month">월간</TabsTrigger>
          </TabsList>
        }
      >
        <TabsContent value="week" className="flex flex-col">
          <WeekView selected={selected} today={today} onSelect={setSelected} reservations={reservations} leaves={leaves} />
        </TabsContent>
        <TabsContent value="month">
          <ScheduleCalendar selected={selected} today={today} onSelect={selectDate} />
        </TabsContent>
      </DashboardCard>
    </Tabs>
  );
}

function WeekView({
  selected,
  today,
  onSelect,
  reservations,
  leaves,
}: {
  selected: string;
  today: string;
  onSelect: (date: string) => void;
  reservations: boolean;
  leaves: boolean;
}) {
  const weekStart = weekStartOf(selected);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const [year, month] = selected.split("-").map(Number);

  const windowRange = daysRange(weekStart, WINDOW_DAYS);
  const events = useRangeEvents(windowRange);
  const myReservations = useRangeMyReservations(windowRange, reservations);
  const leaveCalendar = useLeaveCalendar(daysRange(weekStart, 7), leaves);
  const holidays = useHolidayMap([weekDays.map((date) => ({ date }))]);

  const items: ScheduleItem[] = [
    ...(events.data?.events ?? []).map((event) => {
      const { from, to } = eventDateSpan(event);
      return {
        key: `event-${event.id}`,
        from,
        to,
        allDay: !!event.isAllDay,
        startTime: toKstParts(event.eventStartAt).time,
        title: event.title,
        meta: "일정",
        href: `/boards/${event.boardId}/posts/${event.id}`,
      };
    }),
    ...(myReservations.data?.data ?? []).map((reservation) => {
      const start = toKstParts(reservation.startAt);
      return {
        key: `reservation-${reservation.id}`,
        from: start.date,
        to: start.date,
        allDay: false,
        startTime: start.time,
        title: reservation.title || reservation.facility.name,
        meta: reservation.facility.name,
        href: "/reservations/me",
      };
    }),
  ];
  const onDate = (date: string) => items.filter((item) => item.from <= date && date <= item.to);
  const loaded = !events.isLoading && !myReservations.isLoading;

  // 휴가자는 덧붙이는 정보라 실패해도 일정 목록은 그대로 두고 휴가 줄에서만 알린다.
  const failed = events.error ?? myReservations.error;
  const retry = () => {
    if (events.isError) void events.refetch();
    if (myReservations.isError) void myReservations.refetch();
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium tabular-nums" aria-live="polite">
          {year}년 {month}월
        </p>
        <div className="flex items-center gap-1">
          {selected !== today && (
            <Button variant="ghost" size="sm" onClick={() => onSelect(today)}>
              오늘
            </Button>
          )}
          <Button variant="outline" size="icon-sm" aria-label="이전 주" onClick={() => onSelect(addDays(selected, -7))}>
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="다음 주" onClick={() => onSelect(addDays(selected, 7))}>
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekDays.map((date, index) => {
          const isSelected = date === selected;
          const holiday = holidays.get(date);
          const hasItems = loaded && onDate(date).length > 0;
          return (
            <button
              key={date}
              type="button"
              title={holiday}
              aria-pressed={isSelected}
              aria-label={`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 ${WEEKDAYS[index]}요일${holiday ? ` ${holiday}` : ""}${hasItems ? " 일정 있음" : ""}`}
              onClick={() => onSelect(date)}
              className={cn(
                "flex flex-col items-center gap-0.5 rounded-md py-1.5 transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                isSelected ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                // 오늘은 요일 색(토 파랑·일/공휴일 빨강)과 겹치지 않게 테두리로 표시한다.
                !isSelected && date === today && "ring-1 ring-primary ring-inset",
              )}
            >
              {/* 월 달력과 같은 규칙: 토요일 파랑, 일요일·공휴일 빨강 (고른 날은 강조 배경이라 흰 글자) */}
              <span className={cn("text-xs", isSelected ? "text-primary-foreground/85" : index === 0 || index === 6 ? weekdayColor(index) : "text-muted-foreground")}>
                {WEEKDAYS[index]}
              </span>
              <span className={cn("text-sm font-medium tabular-nums", !isSelected && dayColor(index, !!holiday))}>
                {Number(date.slice(8))}
              </span>
              <span
                className={cn("size-1 rounded-full", hasItems ? (isSelected ? "bg-primary-foreground" : "bg-primary") : "bg-transparent")}
                aria-hidden
              />
            </button>
          );
        })}
      </div>

      <CardState isLoading={!loaded} error={failed} onRetry={retry} skeleton={<ListSkeleton rows={2} />}>
        <DayItems
          date={selected}
          rows={onDate(selected)}
          next={items.filter((item) => item.from > selected).sort((a, b) => (a.from + a.startTime).localeCompare(b.from + b.startTime))[0]}
          holiday={holidays.get(selected)}
          onLeave={leaveCalendar.data?.find((leaveDay) => leaveDay.date === selected)}
          leaveFailed={leaveCalendar.isError}
          onRetryLeave={() => void leaveCalendar.refetch()}
        />
      </CardState>
    </div>
  );
}

function DayItems({
  date,
  rows,
  next,
  holiday,
  onLeave,
  leaveFailed,
  onRetryLeave,
}: {
  date: string;
  rows: ScheduleItem[];
  next: ScheduleItem | undefined;
  holiday: string | undefined;
  onLeave: LeaveCalendarDay | undefined;
  leaveFailed: boolean;
  onRetryLeave: () => void;
}) {
  // 종일(또는 전날부터 이어지는) 일정을 맨 위에, 나머지는 시각 순
  const timeOf = (item: ScheduleItem) => (item.allDay || item.from !== date ? "종일" : item.startTime);
  const sorted = [...rows].sort((a, b) => (timeOf(a) === "종일" ? "" : timeOf(a)).localeCompare(timeOf(b) === "종일" ? "" : timeOf(b)));

  return (
    <div className="space-y-2">
      {holiday && <p className="text-xs text-muted-foreground">공휴일 · {holiday}</p>}
      {sorted.length === 0 ? (
        <div className="flex items-start gap-3 rounded-md bg-muted/60 p-3">
          <CalendarX2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-medium">선택한 날짜에 일정이 없어요</p>
            {next && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                다음 일정은 {monthDay(next.from)} ({WEEKDAYS[weekdayOf(next.from)]})입니다.
              </p>
            )}
          </div>
        </div>
      ) : (
        <ul className="divide-y">
          {sorted.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/50">
                <span className="w-10 shrink-0 text-xs tabular-nums text-muted-foreground">{timeOf(item)}</span>
                <span className="min-w-0 flex-1 truncate">{item.title}</span>
                <span className="max-w-24 shrink-0 truncate text-xs text-muted-foreground">{item.meta}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {onLeave && onLeave.count > 0 && (
        <p className="border-t pt-2 text-xs text-muted-foreground">
          휴가 {onLeave.count}명: {onLeave.people.map((person) => person.name).join(", ")}
        </p>
      )}
      {leaveFailed && (
        <p className="flex items-center gap-2 border-t pt-2 text-xs text-muted-foreground">
          휴가자 정보를 불러오지 못했습니다.
          <Button variant="link" size="xs" className="h-auto p-0" onClick={onRetryLeave}>
            다시 시도
          </Button>
        </p>
      )}
    </div>
  );
}
