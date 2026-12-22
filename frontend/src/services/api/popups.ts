// 백엔드 common/popups.controller 대응 (/common/popups)
import { apiFetch } from "@/services/api-client";
import type { PageResult } from "@/types/pagination";
import type { ActivePopup, AdminPopup, AdminPopupDetail } from "@/types/popup";

// CreatePopupDto / UpdatePopupDto
export interface PopupInput {
  title: string;
  content: string; // 에디터 HTML (서버가 정제, 본문 이미지는 서버가 <img>에서 찾아 연결)
  link: string; // 사이트 안 주소(/로 시작)만, 빈 문자열 = 없음
  startAt: string; // ISO (시간대 포함)
  endAt: string;
  departmentIds: number[]; // 비우면 전체 (고른 부서의 하위 부서도 포함)
}

// 지금 노출 중이고 내가 대상인 팝업 (회원 전체)
export function fetchActivePopups() {
  return apiFetch<ActivePopup[]>("/common/popups/active");
}

// 이하 POPUPS 기능을 가진 관리자만
export function fetchAdminPopups(query: { page: number; take: number }) {
  return apiFetch<PageResult<AdminPopup>>("/common/popups", { query });
}

export function fetchAdminPopup(id: number) {
  return apiFetch<AdminPopupDetail>(`/common/popups/${id}`);
}

export function createPopup(input: PopupInput) {
  return apiFetch<AdminPopupDetail>("/common/popups", { method: "POST", body: input });
}

export function updatePopup({ id, input }: { id: number; input: PopupInput }) {
  return apiFetch<AdminPopupDetail>(`/common/popups/${id}`, { method: "PATCH", body: input });
}

export function deletePopup(id: number) {
  return apiFetch<boolean>(`/common/popups/${id}`, { method: "DELETE" });
}
