import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { ErrorState, LoadingState } from "@/components/common/data-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// 대시보드 카드: 제목(+ 개수) + 오른쪽 버튼·링크 + 내용
export function DashboardCard({
  title,
  count,
  href,
  linkLabel = "전체 보기",
  actions,
  className,
  children,
}: {
  title: string;
  count?: number;
  href?: string;
  linkLabel?: string;
  actions?: React.ReactNode; // 제목 오른쪽에 두는 버튼·탭
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-lg border bg-card p-4 md:p-5", className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold">
          <span className="truncate">{title}</span>
          {count !== undefined && (
            <span className="rounded-md bg-muted px-1.5 text-xs font-medium tabular-nums text-muted-foreground">{count}</span>
          )}
        </h2>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        {href && (
          <Link href={href} className="flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
            {linkLabel}
            <ChevronRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

// 숫자 하나를 보여 주는 칸 (누르면 해당 화면으로 이동). highlight는 한 화면에 하나만 쓴다.
export function StatTile({
  label,
  value,
  unit,
  href,
  icon: Icon,
  description,
  progress,
  highlight = false,
  isLoading = false,
  error,
  onRetry,
}: {
  label: string;
  value: number | string | undefined;
  unit: string;
  href: string;
  icon?: LucideIcon;
  description?: string;
  progress?: number; // 0~1, 주면 아래에 진행 막대
  highlight?: boolean;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  // 조회 실패: 링크 안에 버튼을 둘 수 없어 링크 대신 일반 칸으로 그린다.
  if (error && !isLoading) {
    return (
      <div className="flex min-w-0 flex-col rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium text-muted-foreground">{label}</p>
          {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">불러오지 못했습니다.</p>
        {onRetry && (
          <Button variant="link" size="xs" className="h-auto w-fit p-0" onClick={onRetry}>
            다시 시도
          </Button>
        )}
      </div>
    );
  }

  const subText = highlight ? "text-primary-foreground/85" : "text-muted-foreground";

  return (
    <Link
      href={href}
      className={cn(
        "group flex min-w-0 flex-col rounded-lg border p-4 transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        highlight ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card hover:bg-muted/50",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={cn("truncate text-sm font-medium", subText)}>{label}</p>
        {Icon && <Icon className={cn("size-4 shrink-0", subText)} aria-hidden />}
      </div>
      {isLoading ? (
        <Skeleton className={cn("mt-2 h-8 w-16", highlight && "bg-primary-foreground/20")} />
      ) : (
        <p className="mt-2 text-2xl font-semibold tabular-nums">
          {value ?? "-"}
          <span className={cn("ml-1 text-sm font-normal", subText)}>{unit}</span>
        </p>
      )}
      {progress !== undefined && !isLoading && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}%` }} />
        </div>
      )}
      {description && (
        <p className={cn("mt-1.5 flex items-center gap-0.5 truncate text-xs", subText)}>
          {description}
          {highlight && <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
        </p>
      )}
    </Link>
  );
}

// 목록 카드의 로딩 모양
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y" role="status" aria-live="polite">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 py-3">
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-5 w-12" />
        </div>
      ))}
      <span className="sr-only">불러오는 중입니다</span>
    </div>
  );
}

// 카드 안의 로딩·오류 표시 (데이터가 준비되면 children). skeleton을 주지 않으면 스피너.
export function CardState({
  isLoading,
  error,
  onRetry,
  skeleton,
  children,
}: {
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  skeleton?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (isLoading) return <>{skeleton ?? <LoadingState />}</>;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  return <>{children}</>;
}

// 카드 안의 빈 목록 문구
export function CardEmpty({ message }: { message: string }) {
  return <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-muted-foreground">{message}</p>;
}
