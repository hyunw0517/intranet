import type { Metadata } from "next";
import { PopupCreateView } from "@/features/admin/components/popups/popup-edit-view";

export const metadata: Metadata = { title: "새 팝업" };

export default function AdminPopupCreatePage() {
  return <PopupCreateView />;
}
