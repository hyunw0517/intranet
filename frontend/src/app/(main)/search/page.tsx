import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/common/data-state";
import { PageHeader } from "@/components/layout/page-header";
import { SearchView } from "@/features/board/components/search-view";

export const metadata: Metadata = { title: "통합검색" };

// 검색어·게시판·페이지는 URL 쿼리(useSearchParams)라 Suspense로 감싼다.
export default function SearchPage() {
  return (
    <>
      <PageHeader title="통합검색" description="읽을 수 있는 게시판의 글을 제목·내용·작성자로 찾습니다." />
      <Suspense fallback={<LoadingState />}>
        <SearchView />
      </Suspense>
    </>
  );
}
