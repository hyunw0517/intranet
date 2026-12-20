import type { Metadata } from "next";
import { OrgChartView } from "@/features/org-chart/components/org-chart-view";

export const metadata: Metadata = { title: "조직도" };

// 제목과 탭은 레이아웃이 그린다.
export default function OrganizationPage() {
  return <OrgChartView />;
}
