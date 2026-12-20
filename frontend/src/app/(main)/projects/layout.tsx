import { AddonGate } from "@/features/addon/guards/addon-gate";
import { ProjectNav } from "@/features/project/components/project-nav";

// 과제 관리 (애드온 projects, 꺼져 있으면 404)
// 탭 화면(프로젝트·내 할 일·거래처)은 제목 + 탭을 공통으로 그리고, 상세 화면은 자기 제목을 그린다.
export default function ProjectsLayout({ children }: LayoutProps<"/projects">) {
  return (
    <AddonGate name="projects">
      <ProjectNav />
      {children}
    </AddonGate>
  );
}
