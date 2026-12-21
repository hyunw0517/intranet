"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { BOARD_ICON, boardHref } from "@/features/board/components/board-nav-group";
import { useBoardNavigation } from "@/features/board/hooks/use-board-navigation";
import { cn } from "@/lib/utils";
import type { ShellVariant } from "./nav-items";
import { useVisibleNav } from "./use-visible-nav";

interface MenuEntry {
  key: string;
  title: string;
  context: string; // 결과 오른쪽의 위치 (메뉴 그룹 이름, 게시판은 "게시판 · 카테고리")
  href: string;
  icon: LucideIcon;
}

// 공백·대소문자를 무시하고 비교한다. ("시설예약"으로도 "시설 예약"을 찾는다)
const normalize = (text: string) => text.replace(/\s+/g, "").toLowerCase();

// 사이드바에 보이는 메뉴 = 검색할 수 있는 메뉴
// - 고정 메뉴는 사이드바와 같은 필터(useVisibleNav), 게시판은 사이드바와 같은 캐시(읽을 수 있는 게시판만)
// - 카테고리는 이동할 화면이 없어 결과에서 빼고, 하위 게시판의 위치로만 보여 준다.
function useMenuEntries(variant: ShellVariant): MenuEntry[] {
  const nav = useVisibleNav(variant);
  // 게시판 메뉴는 직원 화면에만 있다. (직원 화면은 사이드바가 받아 둔 캐시를 쓴다)
  const { data: boards } = useBoardNavigation(variant === "main");

  return useMemo(() => {
    const groups = nav.map((group) =>
      group.items.map((item) => ({ key: item.href, title: item.title, context: group.label, href: item.href, icon: item.icon })),
    );
    if (variant !== "main" || !boards) return groups.flat();

    const names = new Map(boards.map((b) => [b.id, b.name]));
    const boardEntries = boards
      .filter((b) => b.type !== "CATEGORY")
      .map((b) => {
        const category = b.parentBoardId !== null ? names.get(b.parentBoardId) : undefined;
        return {
          key: `board-${b.id}`,
          title: b.name,
          context: category ? `게시판 · ${category}` : "게시판",
          href: boardHref(b.id),
          icon: BOARD_ICON[b.type],
        };
      });
    // 사이드바와 같은 순서: 첫 그룹(업무) → 게시판 → 나머지(개인)
    const [first = [], ...rest] = groups;
    return [...first, ...boardEntries, ...rest.flat()];
  }, [nav, boards, variant]);
}

// 단축키 표시: Mac은 ⌘K, 그 외는 Ctrl K (서버 렌더링과 첫 렌더는 Ctrl, hydration 불일치 방지)
const noopSubscribe = () => () => {};
function useShortcutLabel() {
  return useSyncExternalStore(
    noopSubscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

// 메뉴 검색 창이 아닌 다른 모달 창(Dialog·AlertDialog·Sheet)이 열려 있는지
// role="dialog"로 찾으면 팝오버(알림 등)도 걸린다. 팝오버는 메뉴 검색이 열리면 저절로 닫히므로 막지 않는다.
const MODAL_SELECTOR = '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"]';
const isOtherDialogOpen = () =>
  Array.from(document.querySelectorAll(MODAL_SELECTOR)).some((el) => !el.hasAttribute("data-menu-search"));

// 헤더 메뉴 검색: 사이드바 메뉴를 이름으로 찾아 이동 (Ctrl K / ⌘K로 열고 Esc로 닫는다)
export function MenuSearch({ variant }: { variant: ShellVariant }) {
  const [open, setOpen] = useState(false);
  const shortcut = useShortcutLabel();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // 한글 입력 상태에서는 e.key가 "ㅏ"라서 키 위치(code)로 판단한다.
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyK" && !e.isComposing) {
        e.preventDefault(); // 브라우저 주소창 검색 단축키를 막는다.
        // 다른 창(글 수정 등)이 열려 있으면 그 위에 겹쳐 열지 않는다.
        if (isOtherDialogOpen()) return;
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="hidden w-56 justify-start gap-2 font-normal text-muted-foreground md:inline-flex"
      >
        <Search aria-hidden />
        <span className="flex-1 text-left">메뉴 검색</span>
        <kbd className="rounded border bg-muted px-1.5 font-sans text-xs" aria-hidden>
          {shortcut}
        </kbd>
      </Button>
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} className="md:hidden" aria-label="메뉴 검색">
        <Search />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-menu-search showCloseButton={false} className="top-[15%] translate-y-0 gap-0 p-0 sm:max-w-lg">
          <DialogTitle className="sr-only">메뉴 검색</DialogTitle>
          <DialogDescription className="sr-only">메뉴 이름을 입력하고 위·아래 방향키로 고른 뒤 Enter로 이동합니다.</DialogDescription>
          {/* 열 때마다 새로 마운트되어 검색어·선택이 초기화된다. */}
          {open && <MenuSearchPanel variant={variant} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function MenuSearchPanel({ variant, onDone }: { variant: ShellVariant; onDone: () => void }) {
  const router = useRouter();
  const entries = useMenuEntries(variant);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const q = normalize(query);
  const results = q ? entries.filter((e) => normalize(e.title).includes(q) || normalize(e.context).includes(q)) : entries;
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  // 방향키로 고른 항목이 목록 밖이면 보이게 스크롤한다.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const go = (entry: MenuEntry | undefined) => {
    if (!entry) return;
    router.push(entry.href);
    onDone();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return; // 한글 조합 중 Enter는 글자 확정이다.
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[activeIndex]);
    }
  };

  const optionId = (index: number) => `${listId}-${index}`;

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="메뉴 이름"
          role="combobox"
          aria-label="메뉴 검색"
          // 결과가 없으면 목록을 그리지 않으므로 펼침 상태·연결도 빼 둔다.
          aria-expanded={results.length > 0}
          aria-controls={results.length > 0 ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={results.length > 0 ? optionId(activeIndex) : undefined}
          className="h-11 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
        <kbd className="rounded border bg-muted px-1.5 font-sans text-xs text-muted-foreground">Esc</kbd>
      </div>
      {results.length === 0 ? (
        <p className="px-4 py-8 text-center text-muted-foreground" role="status">
          일치하는 메뉴가 없습니다.
        </p>
      ) : (
        <ul ref={listRef} id={listId} role="listbox" aria-label="메뉴" className="max-h-80 overflow-y-auto p-1.5">
          {results.map((entry, index) => (
            <li
              key={entry.key}
              id={optionId(index)}
              data-index={index}
              role="option"
              aria-selected={index === activeIndex}
              onMouseMove={() => index !== activeIndex && setActive(index)}
              // 입력창의 포커스를 유지한다. (클릭해도 이동만 하고 포커스가 옮겨 가지 않게)
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(entry)}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2",
                index === activeIndex && "bg-muted",
              )}
            >
              <entry.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{entry.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{entry.context}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
