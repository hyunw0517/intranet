"use client";

import { ChevronDown, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { DemoAccount } from "../demo-accounts";

interface DemoAccountListProps {
  accounts: DemoAccount[];
  onSelect: (account: DemoAccount) => void;
  disabled: boolean;
}

// 로그인 버튼 아래 [체험계정]: 펼치면 계정 목록, 하나를 누르면 그 계정으로 바로 로그인한다.
// 지원 서류를 보고 들어온 방문자가 README의 계정을 옮겨 적다 실패하고 떠나는 일을 없앤다.
export function DemoAccountList({ accounts, onSelect, disabled }: DemoAccountListProps) {
  return (
    <Collapsible className="grid gap-2">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="outline" className="group w-full">
          체험계정
          <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" aria-hidden />
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent className="grid gap-2">
        <ul className="divide-y overflow-hidden rounded-md border">
          {accounts.map((account) => (
            <li key={account.empNo}>
              <button
                type="button"
                onClick={() => onSelect(account)}
                disabled={disabled}
                className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
              >
                <UserRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{account.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{account.scope}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{account.empNo}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-center text-xs text-muted-foreground">
          누르면 바로 로그인됩니다 · 데이터는 매일 오전 4시에 초기화됩니다
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}
