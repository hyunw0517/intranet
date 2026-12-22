"use client";

import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { FormError, FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getErrorMessage } from "@/lib/error-message";
import { useAuth } from "@/providers/auth-provider";
import { ApiError } from "@/services/api-client";
import type { DemoAccount } from "../demo-accounts";
import { DemoAccountList } from "./demo-account-list";
import { FindAccountDialog } from "./find-account-dialog";

interface FieldErrors {
  empNo?: string;
  password?: string;
}

interface Credentials {
  empNo: string;
  password: string;
}

// 로그인 성공 후 이동은 GuestOnlyGate가 처리한다. (status가 authenticated로 바뀌면 ?next= 경로로 이동)
// demoAccounts는 데모 배포(DEMO_MODE)에서만 넘어온다.
export function LoginForm({ demoAccounts }: { demoAccounts?: DemoAccount[] }) {
  const { login, sessionExpired } = useAuth();
  const [empNo, setEmpNo] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false); // 기본 해제: 체크하지 않으면 브라우저를 닫을 때 로그아웃
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const mutation = useMutation({
    mutationFn: (c: Credentials) => login(c.empNo.trim(), c.password, rememberMe),
  });

  // 입력란도 채워 어떤 계정으로 들어가는지 보이게 한다
  const loginAsDemo = (account: DemoAccount) => {
    setEmpNo(account.empNo);
    setPassword(account.password);
    setFieldErrors({});
    mutation.mutate({ empNo: account.empNo, password: account.password });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errors: FieldErrors = {};
    if (!empNo.trim()) errors.empNo = "사번을 입력해 주세요.";
    if (!password) errors.password = "비밀번호를 입력해 주세요.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    mutation.mutate({ empNo, password });
  };

  // 401은 원인(없는 사번 / 틀린 비밀번호)을 구분하지 않는다. 구분하면 등록된 사번을 알아내는 데 쓰일 수 있다.
  // 403(비활성·퇴사 계정)은 서버 메시지를 그대로 보여 준다.
  const serverError = mutation.error
    ? mutation.error instanceof ApiError && mutation.error.status === 401
      ? "사번 또는 비밀번호가 올바르지 않습니다."
      : getErrorMessage(mutation.error)
    : null;

  return (
    <div className="grid gap-6">
      <div className="grid gap-1 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">로그인</h1>
        <p className="text-muted-foreground">사번과 비밀번호를 입력해 주세요.</p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
        <FormError message={serverError ?? (sessionExpired ? "로그인이 만료되었습니다. 다시 로그인해 주세요." : null)} />

        <FormField id="empNo" label="사번" error={fieldErrors.empNo}>
          <Input
            id="empNo"
            name="empNo"
            autoComplete="username"
            autoFocus
            value={empNo}
            onChange={(e) => setEmpNo(e.target.value)}
            aria-invalid={!!fieldErrors.empNo}
            aria-describedby={fieldErrors.empNo ? "empNo-message" : undefined}
          />
        </FormField>

        <FormField id="password" label="비밀번호" error={fieldErrors.password}>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!fieldErrors.password}
            aria-describedby={fieldErrors.password ? "password-message" : undefined}
          />
        </FormField>

        <div className="flex items-center gap-2">
          <Checkbox
            id="rememberMe"
            checked={rememberMe}
            onCheckedChange={(checked) => setRememberMe(checked === true)}
          />
          <Label htmlFor="rememberMe" className="font-normal">
            로그인 유지
          </Label>
        </div>

        <Button type="submit" className="mt-2 w-full" disabled={mutation.isPending}>
          {mutation.isPending && <Loader2 className="animate-spin" aria-hidden />}
          로그인
        </Button>

        {demoAccounts && (
          <DemoAccountList accounts={demoAccounts} onSelect={loginAsDemo} disabled={mutation.isPending} />
        )}
      </form>

      <div className="flex items-center justify-between gap-2 border-t pt-4">
        <FindAccountDialog />
        <Button asChild variant="outline" size="sm">
          <Link href="/register">회원가입</Link>
        </Button>
      </div>
    </div>
  );
}
