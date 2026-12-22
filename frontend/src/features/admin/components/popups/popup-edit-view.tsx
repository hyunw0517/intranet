"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/data-state";
import { PageHeader } from "@/components/layout/page-header";
import { getErrorMessage } from "@/lib/error-message";
import { ApiError } from "@/services/api-client";
import { createPopup, updatePopup, type PopupInput } from "@/services/api/popups";
import { useAdminPopup, useAdminPopupMutation } from "../../hooks/use-admin-popups";
import { PopupForm } from "./popup-form";

// 목록으로 돌아가는 링크 (불러오는 중·오류일 때도 보인다)
function BackToList() {
  return (
    <Link href="/admin/popups" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden />
      팝업 목록
    </Link>
  );
}

// 새 팝업 (/admin/popups/new)
export function PopupCreateView() {
  const router = useRouter();
  const mutation = useAdminPopupMutation(createPopup);

  return (
    <div className="mx-auto max-w-4xl">
      <BackToList />
      <PageHeader title="새 팝업" />
      <PopupForm
        initial={null}
        submitLabel="등록"
        pending={mutation.isPending || mutation.isSuccess}
        serverError={mutation.isError ? getErrorMessage(mutation.error) : null}
        onSubmit={(input: PopupInput) =>
          mutation.mutate(input, {
            onSuccess: () => {
              toast.success("팝업을 등록했습니다.");
              router.replace("/admin/popups");
            },
          })
        }
      />
    </div>
  );
}

// 팝업 수정 (/admin/popups/[id])
export function PopupEditView({ id }: { id: number }) {
  const router = useRouter();
  const { data, isPending, isError, error, refetch } = useAdminPopup(id);
  const mutation = useAdminPopupMutation(updatePopup);

  return (
    <div className="mx-auto max-w-4xl">
      <BackToList />
      <PageHeader title="팝업 수정" />
      {isPending ? (
        <LoadingState />
      ) : isError ? (
        error instanceof ApiError && error.status === 404 ? (
          <EmptyState message="팝업을 찾을 수 없습니다. 삭제되었을 수 있습니다." />
        ) : (
          <ErrorState error={error} onRetry={() => refetch()} />
        )
      ) : (
        <PopupForm
          key={data.id}
          initial={data}
          submitLabel="저장"
          pending={mutation.isPending || mutation.isSuccess}
          serverError={mutation.isError ? getErrorMessage(mutation.error) : null}
          onSubmit={(input) =>
            mutation.mutate(
              { id, input },
              {
                onSuccess: () => {
                  toast.success("팝업을 저장했습니다.");
                  router.replace("/admin/popups");
                },
              },
            )
          }
        />
      )}
    </div>
  );
}
