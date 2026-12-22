"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { RichTextContent } from "@/components/editor/rich-text-content";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/providers/auth-provider";
import type { ActivePopup } from "@/types/popup";
import { useActivePopups } from "../hooks/use-dashboard";
import { closePopupUntilReload, hidePopupToday, readDismissedPopupIds } from "../popup-dismiss";

// 직원 대시보드 팝업: 노출 중인 팝업을 최근에 시작한 것부터 하나씩 띄우고, 닫으면 다음 팝업이 열린다.
export function DashboardPopups() {
  const { user } = useAuth();
  if (!user) return null;
  // key: 같은 탭에서 계정이 바뀌면 그 회원의 기록으로 처음부터 다시 읽는다
  return <PopupQueue key={user.id} userId={user.id} />;
}

// 대시보드 본문은 데이터를 받은 뒤 브라우저에서만 그려지므로 저장소를 첫 렌더에서 바로 읽어도 된다.
function PopupQueue({ userId }: { userId: number }) {
  const { data } = useActivePopups();
  const [dismissed, setDismissed] = useState(() => readDismissedPopupIds(userId));

  const queue = (data ?? []).filter((p) => !dismissed.has(p.id));
  const popup = queue[0];
  if (!popup) return null;

  const dismiss = (hideToday: boolean) => {
    if (hideToday) hidePopupToday(userId, popup.id);
    else closePopupUntilReload(userId, popup.id);
    setDismissed((prev) => new Set(prev).add(popup.id));
  };

  // key: 다음 팝업으로 넘어갈 때 체크박스·스크롤·포커스를 새로 시작한다
  return <PopupDialog key={popup.id} popup={popup} remaining={queue.length - 1} onDismiss={dismiss} />;
}

function PopupDialog({
  popup,
  remaining,
  onDismiss,
}: {
  popup: ActivePopup;
  remaining: number;
  onDismiss: (hideToday: boolean) => void;
}) {
  const [hideToday, setHideToday] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const checkboxId = `popup-hide-today-${popup.id}`;
  // ✕·Esc·자세히 보기도 [닫기]와 같이 체크 여부를 따른다
  const close = () => onDismiss(hideToday);

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="flex max-h-[85dvh] flex-col gap-5 overflow-hidden rounded-md p-6 sm:max-w-xl"
        // 첫 포커스는 [닫기] (본문 링크나 체크박스에 먼저 가지 않게)
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          closeRef.current?.focus();
        }}
        // rounded-md: 다른 모달(rounded-xl)보다 덜 둥글게. overflow-hidden: 회색 제목·버튼 영역이 둥근 모서리 밖으로 나오지 않게
        // 바깥 클릭으로는 닫지 않는다 (본문을 다 읽기 전에 화면을 잘못 눌러 닫히지 않게)
        onInteractOutside={(e) => e.preventDefault()}
      >
        {/* 제목 영역은 푸터와 같은 옅은 회색 바탕으로 테두리까지 채운다. pr-12: 오른쪽 위 ✕ 버튼과 겹치지 않게 */}
        <DialogHeader className="-mx-6 -mt-6 border-b bg-muted/50 py-4 pr-12 pl-6">
          <DialogTitle>{popup.title}</DialogTitle>
          <DialogDescription className={remaining > 0 ? undefined : "sr-only"}>
            {remaining > 0 ? `닫으면 다음 팝업이 열립니다. (남은 팝업 ${remaining}개)` : "공지 팝업"}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <RichTextContent html={popup.content} />
        </div>
        {popup.link && (
          <Button asChild variant="outline" className="w-full">
            <Link href={popup.link} onClick={close}>
              자세히 보기
            </Link>
          </Button>
        )}
        {/* 기본 푸터는 Dialog 기본 여백(p-4)에 맞춰 늘어나므로, 넓힌 여백(p-6)에 맞춰 테두리까지 다시 늘린다 */}
        <DialogFooter className="-mx-6 -mb-6 flex-row rounded-none items-center justify-between gap-2 px-6 py-4 sm:justify-between">
          <div className="flex items-center gap-2">
            <Checkbox id={checkboxId} checked={hideToday} onCheckedChange={(v) => setHideToday(v === true)} />
            <Label htmlFor={checkboxId} className="font-normal text-muted-foreground">
              오늘 하루 보지 않기
            </Label>
          </div>
          <Button ref={closeRef} size="sm" onClick={close}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
