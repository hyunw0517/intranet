import type { Metadata } from "next";
import { ClientListView } from "@/features/project/components/client-list-view";

export const metadata: Metadata = { title: "거래처" };

// 제목과 탭은 레이아웃(ProjectNav)이 그린다.
export default function ClientsPage() {
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">프로젝트·견적에 연결하는 고객사와 담당자입니다. 누구나 등록·수정할 수 있습니다.</p>
      <ClientListView />
    </>
  );
}
