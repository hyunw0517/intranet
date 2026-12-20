import type { Metadata } from "next";
import { DirectoryView } from "@/features/org-chart/components/directory-view";

export const metadata: Metadata = { title: "사원 검색" };

// 제목과 탭은 레이아웃이 그린다.
export default function DirectoryPage() {
  return <DirectoryView />;
}
