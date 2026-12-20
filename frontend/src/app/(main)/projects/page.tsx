import type { Metadata } from "next";
import { ProjectListView } from "@/features/project/components/project-list-view";

export const metadata: Metadata = { title: "과제 관리" };

// 제목과 탭은 레이아웃(ProjectNav)이 그린다.
export default function ProjectsPage() {
  return <ProjectListView />;
}
