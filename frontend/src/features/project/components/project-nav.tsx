"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/projects", label: "프로젝트" },
  { href: "/projects/my-tasks", label: "내 할 일" },
  { href: "/projects/clients", label: "거래처" },
];

// 과제 관리 제목 + 화면 안의 이동 (프로젝트 / 내 할 일 / 거래처) - 사이드바 메뉴는 "과제 관리" 하나
// 제목을 탭 위에 고정해 탭을 바꿔도 탭 위치가 움직이지 않게 한다.
// 프로젝트 상세·견적 화면은 자기 제목과 "프로젝트 목록" 링크가 있어 그리지 않는다.
export function ProjectNav() {
  const pathname = usePathname();
  if (!LINKS.some((link) => link.href === pathname)) return null;

  return (
    <>
      <PageHeader title="과제 관리" description="참여한 프로젝트와 내 과제, 거래처를 관리합니다." />
      <nav aria-label="과제 관리" className="mb-6 flex gap-1 border-b">
        {LINKS.map((link) => {
          const active = link.href === pathname;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
