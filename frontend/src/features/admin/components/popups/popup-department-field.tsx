"use client";

import { useMemo } from "react";
import { LoadingState } from "@/components/common/data-state";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { Department } from "@/types/organization";
import type { PopupDepartment } from "@/types/popup";
import { useDepartments } from "../../hooks/use-organization";

interface PopupDepartmentFieldProps {
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  removed: PopupDepartment[]; // 저장 후 삭제된 대상 부서 (저장하면 대상에서 빠진다)
  error?: string;
}

// 노출 대상 부서 선택 (트리 순서 체크박스)
// 상위 부서를 고르면 하위 부서는 "상위 부서에 포함"으로 체크된 채 잠긴다. (서버도 하위 부서를 포함해 판단)
// 하위 부서를 따로 저장하지 않도록 상위를 고를 때 이미 고른 하위는 선택에서 뺀다.
export function PopupDepartmentField({ selectedIds, onChange, removed, error }: PopupDepartmentFieldProps) {
  const departments = useDepartments();
  const list = useMemo(() => departments.data ?? [], [departments.data]);
  const parentOf = useMemo(() => new Map(list.map((d) => [d.id, d.parentDepartmentId])), [list]);

  const selected = new Set(selectedIds);
  // 고른 상위 부서가 있으면 그 이름 (자기 자신은 제외)
  const includedBy = (d: Department) => {
    for (let p = parentOf.get(d.id) ?? null, guard = 0; p !== null && guard < list.length; p = parentOf.get(p) ?? null, guard++) {
      if (selected.has(p)) return list.find((x) => x.id === p)?.name ?? "";
    }
    return null;
  };

  const isDescendantOf = (id: number, ancestorId: number) => {
    for (let p = parentOf.get(id) ?? null, guard = 0; p !== null && guard < list.length; p = parentOf.get(p) ?? null, guard++) {
      if (p === ancestorId) return true;
    }
    return false;
  };

  const toggle = (id: number, checked: boolean) => {
    if (!checked) return onChange(selectedIds.filter((x) => x !== id));
    onChange([...selectedIds.filter((x) => !isDescendantOf(x, id)), id]);
  };

  if (departments.isPending) return <LoadingState label="부서 목록을 불러오는 중입니다" />;

  return (
    <div className="grid gap-1.5">
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">등록된 부서가 없습니다.</p>
      ) : (
        <div
          role="group"
          aria-label="노출 대상 부서"
          className="grid max-h-64 gap-2 overflow-y-auto rounded-md border p-3"
        >
          {list.map((d) => {
            const parentName = includedBy(d);
            return (
              <div key={d.id} className="flex items-center gap-2" style={{ paddingLeft: `${d.depth * 1.25}rem` }}>
                <Checkbox
                  id={`popup-dept-${d.id}`}
                  checked={parentName !== null || selected.has(d.id)}
                  disabled={parentName !== null}
                  onCheckedChange={(v) => toggle(d.id, v === true)}
                />
                <Label htmlFor={`popup-dept-${d.id}`} className="font-normal">
                  {d.name}
                  {parentName !== null && <span className="text-xs text-muted-foreground">({parentName}에 포함)</span>}
                </Label>
              </div>
            );
          })}
        </div>
      )}
      {removed.length > 0 && (
        <p className="text-xs text-muted-foreground">
          삭제된 부서 {removed.map((d) => d.name).join(", ")}는 저장하면 대상에서 빠집니다.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
