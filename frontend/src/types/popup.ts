// 팝업 응답 타입 (백엔드 common/popups.service.ts) - 관리 화면과 직원 대시보드가 함께 쓴다

// 노출 대상 부서. 저장 후 부서가 삭제되면 deleted: true (누구에게도 맞지 않는다)
export interface PopupDepartment {
  id: number;
  name: string;
  deleted: boolean;
}

// GET /common/popups 목록 항목 (본문 없음)
export interface AdminPopup {
  id: number;
  title: string;
  link: string | null;
  startAt: string;
  endAt: string;
  createdAt: string;
  updatedAt: string;
  departments: PopupDepartment[]; // 비어 있으면 전체
}

// GET /common/popups/:id (수정 화면)
export interface AdminPopupDetail extends AdminPopup {
  content: string;
}

// GET /common/popups/active (직원 대시보드)
export interface ActivePopup {
  id: number;
  title: string;
  content: string;
  link: string | null;
  startAt: string;
  endAt: string;
}

export type PopupStatus = "scheduled" | "active" | "ended";

export const POPUP_STATUS_LABEL: Record<PopupStatus, string> = {
  scheduled: "예정",
  active: "노출 중",
  ended: "종료",
};

// 노출 조건과 같은 기준 (시작 <= 지금 < 종료)
export function popupStatus(popup: Pick<AdminPopup, "startAt" | "endAt">, now = Date.now()): PopupStatus {
  if (now < new Date(popup.startAt).getTime()) return "scheduled";
  if (now < new Date(popup.endAt).getTime()) return "active";
  return "ended";
}
