import { cookies } from "next/headers";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import type { ShellVariant } from "./nav-items";

interface AppShellProps {
  variant: ShellVariant;
  children: React.ReactNode;
  // 권한에 따라 서버에서 받아 오는 메뉴 (직원용 게시판 등). 레이아웃이 기능 컴포넌트를 넣어 준다.
  extraNav?: React.ReactNode;
}

// 직원용 (main)과 관리자용 admin 레이아웃이 공유하는 셸 (사이드바 + 헤더 + 콘텐츠)
export async function AppShell({ variant, children, extraNav }: AppShellProps) {
  // 사이드바 접힘 상태는 shadcn sidebar가 쿠키에 저장한다. 서버에서 읽어 첫 렌더링부터 맞춘다.
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";

  return (
    <SidebarProvider defaultOpen={defaultOpen} data-shell={variant}>
      <AppSidebar variant={variant} extraNav={extraNav} />
      <SidebarInset>
        <AppHeader variant={variant} />
        {/* 넓은 화면에서도 양옆 빈 공간이 커지지 않게 최대 폭을 넉넉히 둔다. 폼처럼 좁아야 하는 화면은 각자 폭을 제한한다. */}
        <div className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 md:px-6 xl:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
