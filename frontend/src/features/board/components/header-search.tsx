"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/providers/auth-provider";
import { SEARCH_QUERY_MAX } from "@/services/api/post-search";
import { searchHref } from "../search-href";

// 헤더 검색창 (게시판 글 통합검색) - 넓은 화면은 입력창, 좁은 화면은 검색 페이지로 가는 아이콘
// 승인 전(GUEST)은 검색 API가 403이라 숨긴다.
export function HeaderSearch() {
  const { user } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState("");

  if (!user || user.role === "GUEST") return null;

  // 검색어 길이 안내는 결과 페이지가 한다. (헤더에서는 바로 이동)
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    router.push(searchHref(q.trim()));
    setQ("");
  };

  return (
    <>
      <form onSubmit={handleSubmit} role="search" className="relative hidden md:block">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={SEARCH_QUERY_MAX}
          placeholder="게시글 통합검색"
          aria-label="게시글 통합검색"
          className="h-8 w-56 pl-8"
        />
      </form>
      <Button asChild variant="ghost" size="icon" className="md:hidden">
        <Link href="/search" aria-label="게시글 통합검색">
          <Search />
        </Link>
      </Button>
    </>
  );
}
