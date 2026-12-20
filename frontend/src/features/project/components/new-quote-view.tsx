"use client";

import { ErrorState, LoadingState } from "@/components/common/data-state";
import { PageHeader } from "@/components/layout/page-header";
import { useProject } from "../hooks/use-projects";
import { BackLink } from "./back-link";
import { QuoteEditor } from "./quote-editor";

// 새 견적 화면 - 프로젝트의 발주처(거래처)가 있어야 쓸 수 있다
export function NewQuoteView({ projectId }: { projectId: number }) {
  const project = useProject(projectId);

  // 불러오는 중·오류일 때도 프로젝트로 돌아갈 수 있게 링크를 둔다 (이름은 아직 몰라 "프로젝트")
  if (project.isPending || project.isError) {
    return (
      <>
        <BackLink href={`/projects/${projectId}`} label="프로젝트" />
        {project.isPending ? <LoadingState /> : <ErrorState error={project.error} onRetry={() => project.refetch()} />}
      </>
    );
  }
  const p = project.data;

  return (
    <>
      <BackLink href={`/projects/${projectId}`} label={p.name} />
      <PageHeader title="새 견적" description={p.client ? `발주처: ${p.client.name} · 견적번호는 저장할 때 매겨집니다.` : undefined} />
      {p.clientId ? (
        <QuoteEditor projectId={projectId} clientId={p.clientId} />
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">견적을 쓰려면 프로젝트 [수정]에서 거래처(발주처)를 먼저 지정해 주세요.</p>
      )}
    </>
  );
}
