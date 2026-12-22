import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PopupEditView } from "@/features/admin/components/popups/popup-edit-view";

export const metadata: Metadata = { title: "팝업 수정" };

// URL의 id만 숫자로 확인하고, 조회는 클라이언트 컴포넌트가 한다 (토큰이 브라우저 메모리에 있어서)
export default async function AdminPopupEditPage({ params }: PageProps<"/admin/popups/[id]">) {
  const { id } = await params;
  const popupId = Number(id);
  if (!Number.isInteger(popupId) || popupId <= 0) notFound();

  return <PopupEditView id={popupId} />;
}
