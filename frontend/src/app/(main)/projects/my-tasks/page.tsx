import type { Metadata } from "next";
import { MyTasksView } from "@/features/project/components/my-tasks-view";

export const metadata: Metadata = { title: "내 할 일" };

// 제목과 탭은 레이아웃(ProjectNav)이 그린다.
export default function MyTasksPage() {
  return <MyTasksView />;
}
