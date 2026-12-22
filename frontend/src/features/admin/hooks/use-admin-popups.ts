"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAdminPopup, fetchAdminPopups } from "@/services/api/popups";
import { dashboardKeys } from "@/features/dashboard/hooks/use-dashboard";

// 관리자 팝업 queryKey (직원 대시보드의 노출 목록은 dashboard 훅이 따로 관리한다)
export const adminPopupKeys = {
  all: ["admin", "popups"] as const,
  list: (page: number) => [...adminPopupKeys.all, "list", page] as const,
  detail: (id: number) => [...adminPopupKeys.all, "detail", id] as const,
};

export function useAdminPopups(page: number) {
  return useQuery({
    queryKey: adminPopupKeys.list(page),
    queryFn: () => fetchAdminPopups({ page, take: 20 }),
    placeholderData: keepPreviousData,
  });
}

export function useAdminPopup(id: number) {
  return useQuery({ queryKey: adminPopupKeys.detail(id), queryFn: () => fetchAdminPopup(id) });
}

// 생성·수정·삭제 공용: 성공하면 목록·상세와 직원 대시보드의 노출 팝업(5분 캐시)을 다시 조회한다
export function useAdminPopupMutation<TVariables, TData>(mutationFn: (variables: TVariables) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: adminPopupKeys.all }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.popups() }),
      ]),
  });
}
