import type { Metadata } from "next";
import { connection } from "next/server";
import { demoAccounts } from "@/features/auth/demo-accounts";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = { title: "로그인" };

export default async function LoginPage() {
  // 이미지는 한 번 빌드해 어디든 배포하므로 DEMO_MODE는 빌드 때가 아니라 요청 때 읽는다(connection으로 동적 렌더링).
  await connection();
  const isDemo = process.env.DEMO_MODE === "true";

  return <LoginForm demoAccounts={isDemo ? demoAccounts : undefined} />;
}
