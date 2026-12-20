import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// 상세 화면 위 "← 목록" 링크. 불러오는 중·오류(권한 없음 등)일 때도 빠져나갈 수 있게 상태와 관계없이 그린다.
export function BackLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link href={href} className={cn("mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground", className)}>
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}
