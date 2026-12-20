import { PageHeader } from "@/components/layout/page-header";
import { OrgChartNav } from "@/features/org-chart/components/org-chart-nav";

// 조직도 - 제목과 하위 탭을 공통으로 둔다 (탭을 바꿔도 탭 위치가 움직이지 않게)
export default function OrganizationLayout({ children }: LayoutProps<"/organization">) {
  return (
    <>
      <PageHeader title="조직도" description="부서별 구성원을 보고, 이름·사번·부서명으로 직원을 찾습니다." />
      <OrgChartNav />
      {children}
    </>
  );
}
