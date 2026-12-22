"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { FormError, FormField } from "@/components/common/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toKstParts } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PopupInput } from "@/services/api/popups";
import type { AdminPopupDetail } from "@/types/popup";
import { PopupDepartmentField } from "./popup-department-field";

const TITLE_MAX = 100; // CreatePopupDto @Length(1, 100)
const LINK_MAX = 500;
const KST_OFFSET = "+09:00";
const DAY = 24 * 60 * 60 * 1000;

// <input type="datetime-local"> 값(yyyy-MM-ddTHH:mm, KST) ↔ ISO
const toLocalInput = (iso: string) => {
  const { date, time } = toKstParts(iso);
  return `${date}T${time}`;
};
const toIso = (local: string) => `${local}:00${KST_OFFSET}`;

// 서버(POPUP_LINK_REGEX)와 같은 규칙: 사이트 안 주소만
// - // 또는 /\로 시작하면 외부 주소로 해석된다
// - 공백·제어 문자는 받지 않는다 (브라우저가 탭을 지워 "/\t/evil.com"이 //evil.com이 된다)
const INTERNAL_LINK = /^(|\/(?![/\\])[^\s\p{Cc}]*)$/u;
const isInternalLink = (link: string) => INTERNAL_LINK.test(link);

interface PopupFormProps {
  initial: AdminPopupDetail | null; // null이면 새 팝업
  submitLabel: string;
  pending: boolean;
  serverError: string | null;
  onSubmit: (input: PopupInput) => void;
}

type Errors = { title?: string; content?: string; period?: string; link?: string; departments?: string };

// 팝업 작성·수정 폼 (서버도 같은 기준으로 다시 검사한다)
export function PopupForm({ initial, submitLabel, pending, serverError, onSubmit }: PopupFormProps) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [contentEmpty, setContentEmpty] = useState(!initial?.content);
  const [link, setLink] = useState(initial?.link ?? "");
  // 새 팝업은 지금부터 7일
  const [startAt, setStartAt] = useState(() => toLocalInput(initial?.startAt ?? new Date().toISOString()));
  const [endAt, setEndAt] = useState(() => toLocalInput(initial?.endAt ?? new Date(Date.now() + 7 * DAY).toISOString()));
  const [targetAll, setTargetAll] = useState((initial?.departments.length ?? 0) === 0);
  // 삭제된 부서는 다시 저장할 수 없으므로(서버 400) 선택에서 빼고 안내만 한다.
  const [departmentIds, setDepartmentIds] = useState<number[]>(
    initial?.departments.filter((d) => !d.deleted).map((d) => d.id) ?? [],
  );
  const removedDepartments = initial?.departments.filter((d) => d.deleted) ?? [];
  const [errors, setErrors] = useState<Errors>({});
  const [uploading, setUploading] = useState(false);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || uploading) return;

    const next: Errors = {};
    const trimmedLink = link.trim();
    if (!title.trim()) next.title = "제목을 입력하세요.";
    if (contentEmpty) next.content = "내용을 입력하세요.";
    if (!startAt || !endAt) next.period = "시작일시와 종료일시를 입력하세요.";
    else if (new Date(toIso(endAt)) <= new Date(toIso(startAt))) next.period = "종료일시는 시작일시보다 늦어야 합니다.";
    if (!isInternalLink(trimmedLink)) next.link = "/로 시작하는 사이트 안 주소만 입력할 수 있습니다. 공백은 넣을 수 없습니다. (예: /boards/3/posts/120)";
    if (!targetAll && departmentIds.length === 0) next.departments = "대상 부서를 하나 이상 고르세요.";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    onSubmit({
      title: title.trim(),
      content,
      link: trimmedLink,
      startAt: toIso(startAt),
      endAt: toIso(endAt),
      departmentIds: targetAll ? [] : departmentIds,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-5" noValidate>
      <FormError message={serverError} />

      <FormField id="popup-title" label="제목" required error={errors.title}>
        <Input
          id="popup-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TITLE_MAX}
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? "popup-title-message" : undefined}
          className="h-9"
          autoFocus={!initial}
        />
      </FormField>

      <div className="grid gap-1.5">
        <p className="text-sm font-medium">
          기간 <span className="text-destructive" aria-hidden>*</span>
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField id="popup-start" label="시작일시">
            <Input
              id="popup-start"
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
              aria-invalid={!!errors.period}
            />
          </FormField>
          <FormField id="popup-end" label="종료일시">
            <Input
              id="popup-end"
              type="datetime-local"
              value={endAt}
              min={startAt || undefined}
              onChange={(e) => setEndAt(e.target.value)}
              aria-invalid={!!errors.period}
            />
          </FormField>
        </div>
        <p className="text-xs text-muted-foreground">시작일시부터 종료일시 전까지 직원 대시보드에 보입니다.</p>
        {errors.period && (
          <p role="alert" className="text-xs text-destructive">
            {errors.period}
          </p>
        )}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">노출 대상</legend>
        <div className="flex flex-wrap gap-2">
          <TargetButton active={targetAll} onClick={() => setTargetAll(true)}>
            전체
          </TargetButton>
          <TargetButton active={!targetAll} onClick={() => setTargetAll(false)}>
            부서 지정
          </TargetButton>
        </div>
        {targetAll ? (
          <p className="text-xs text-muted-foreground">모든 직원에게 보입니다.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              고른 부서와 그 하위 부서 전체의 소속 직원에게 보입니다. 겸직이면 소속 중 하나만 맞아도 보입니다.
            </p>
            <PopupDepartmentField
              selectedIds={departmentIds}
              onChange={(ids) => {
                setDepartmentIds(ids);
                if (errors.departments) setErrors((prev) => ({ ...prev, departments: undefined }));
              }}
              removed={removedDepartments}
              error={errors.departments}
            />
          </>
        )}
      </fieldset>

      <div className="grid gap-1.5">
        <Label id="popup-content-label">
          내용 <span className="text-destructive" aria-hidden>*</span>
        </Label>
        <RichTextEditor
          id="popup-content"
          labelledBy="popup-content-label"
          initialContent={initial?.content ?? ""}
          onChange={(html, isEmpty) => {
            setContent(html);
            setContentEmpty(isEmpty);
            if (errors.content && !isEmpty) setErrors((prev) => ({ ...prev, content: undefined }));
          }}
          onUploadingChange={setUploading}
        />
        {errors.content && (
          <p role="alert" className="text-xs text-destructive">
            {errors.content}
          </p>
        )}
      </div>

      <FormField
        id="popup-link"
        label="게시글 연결"
        hint="입력하면 팝업 아래에 [자세히 보기] 버튼이 생깁니다. 게시글 주소를 붙여 넣으세요."
        error={errors.link}
      >
        <Input
          id="popup-link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          maxLength={LINK_MAX}
          placeholder="/boards/3/posts/120"
          aria-invalid={!!errors.link}
          aria-describedby="popup-link-message"
          className="h-9"
        />
      </FormField>

      <div className="flex justify-end gap-2 border-t pt-4">
        <Button asChild variant="outline">
          <Link href="/admin/popups">취소</Link>
        </Button>
        <Button type="submit" disabled={pending || uploading}>
          {(pending || uploading) && <Loader2 className="animate-spin" aria-hidden />}
          {uploading ? "이미지 올리는 중" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function TargetButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={active}
      onClick={onClick}
      className={cn(active && "border-primary bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary")}
    >
      {children}
    </Button>
  );
}
