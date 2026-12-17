import { Suspense } from "react";
import { FullPageLoader } from "@/components/common/full-page-loader";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AuthBackground } from "@/features/auth/components/auth-background";
import { AuthFooter } from "@/features/auth/components/auth-footer";
import { GuestOnlyGate } from "@/features/auth/guards/guest-only-gate";

// 로그인·회원가입 등 인증 화면 레이아웃 (사이드바 없이 가운데 정렬)
// GuestOnlyGate가 useSearchParams를 써서 Suspense로 감싼다.
// isolate: 배경(-z-10)이 main의 bg-sidebar 위, 카드 아래에 그려지게 한다(bg-sidebar는 이미지가 오기 전 바탕색).
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <GuestOnlyGate>
        <main data-hide-page-scrollbar className="relative isolate flex min-h-svh flex-col items-center bg-sidebar px-4 pt-16 pb-4">
          <AuthBackground />
          {/* 사진 위에서도 보이도록 반투명 바탕을 깐다. */}
          <div className="absolute top-4 right-4 rounded-md border bg-background/70 backdrop-blur-sm">
            <ThemeToggle />
          </div>
          <div className="my-auto w-full max-w-sm rounded-lg border bg-background p-6 shadow-lg sm:p-8">{children}</div>
          <AuthFooter />
        </main>
      </GuestOnlyGate>
    </Suspense>
  );
}
