import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { PopupListView } from "@/features/admin/components/popups/popup-list-view";

export const metadata: Metadata = { title: "팝업 관리" };

export default function AdminPopupsPage() {
  return (
    <>
      <PageHeader
        title="팝업 관리"
        description="직원 대시보드에 띄울 팝업을 기간과 대상 부서를 정해 등록합니다."
        actions={
          <Button asChild>
            <Link href="/admin/popups/new">
              <Plus aria-hidden />새 팝업
            </Link>
          </Button>
        }
      />
      <PopupListView />
    </>
  );
}
