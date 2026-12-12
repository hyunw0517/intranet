"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { UserAvatar } from "@/components/common/user-avatar";
import { ErrorState, LoadingState } from "@/components/common/data-state";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/lib/error-message";
import {
  CHAT_EDIT_LIMIT_MS,
  CHAT_MESSAGE_MAX_LENGTH,
  deleteChatMessage,
  markChatRead,
  updateChatMessage,
  type ChatMessage,
  type ChatRoomDetail,
} from "@/services/api/chats";
import { buildChatCopyText } from "../chat-copy";
import { messageDate, messageTime, sameMinuteGroup, unreadReaders } from "../chat-display";
import { chatKeys, patchMessageInCache, useChatMessages, useChatMessagesFailure } from "../hooks/use-chats";
import { ChatFileContent } from "./chat-file-content";
import { ChatUserProfileDialog } from "./chat-user-profile-dialog";

// 맨 아래에서 이만큼 안쪽이면 "맨 아래를 보고 있다"로 본다 (새 메시지가 오면 따라 내려간다)
const STICK_THRESHOLD = 80;
// 맨 위까지 이만큼 남으면 이전 메시지를 미리 불러온다
const LOAD_OLDER_MARGIN = 200;
// 스크롤 이벤트가 이만큼(ms) 없으면 멈춘 것으로 본다
const SCROLL_IDLE_MS = 150;

// 대화 내용 (맨 아래가 최신)
// - 보고 있는 동안 마지막 메시지까지 읽음 처리한다.
// - 맨 아래를 보고 있거나 내가 보낸 메시지면 따라 내려가고, 위를 읽는 중이면 그대로 둔다.
// - 맨 위에 가까워지면 이전 메시지를 자동으로 이어 받는다. 실패하면 멈추고 [이전 메시지] 버튼으로 다시 시도한다.
// - 스크롤 기준이 아래쪽(flex-col-reverse, 맨 아래 = scrollTop 0)이라 위에 메시지가 붙거나
//   창 크기가 바뀌어도 아래에서부터의 위치가 유지된다.
export function ChatMessageList({ room, userId }: { room: ChatRoomDetail; userId: number }) {
  const queryClient = useQueryClient();
  const query = useChatMessages(room.id);
  const failure = useChatMessagesFailure(room.id);
  const now = useNow(30 * 1000);

  // 받은 이전 메시지는 스크롤이 멈췄을 때 화면에 붙인다(shownPages).
  // 휠 애니메이션 도중에 붙이면 브라우저가 붙기 전에 정한 목표 위치로 계속 움직여, 새로 붙은 메시지의 맨 위로 튄다.
  const pageCount = query.data?.pages.length ?? 0;
  const [shownPages, setShownPages] = useState(() => Math.max(1, pageCount));
  const waitingToShow = pageCount > shownPages;
  const lastScrollAtRef = useRef(-Infinity);
  useEffect(() => {
    if (!waitingToShow) return;
    let timer: ReturnType<typeof setTimeout>;
    const showWhenIdle = () => {
      const rest = SCROLL_IDLE_MS - (performance.now() - lastScrollAtRef.current);
      if (rest > 0) timer = setTimeout(showWhenIdle, rest);
      else setShownPages(pageCount);
    };
    timer = setTimeout(showWhenIdle, 0);
    return () => clearTimeout(timer);
  }, [waitingToShow, pageCount]);

  // 서버 순서(최신 먼저)를 뒤집는다
  const messages = useMemo(
    () => (query.data?.pages.slice(0, shownPages).flatMap((page) => page.data) ?? []).reverse(),
    [query.data, shownPages],
  );
  const newest = messages.at(-1);
  const oldestId = messages[0]?.id;
  const [profileUserId, setProfileUserId] = useState<number | null>(null); // 사진·이름을 누른 보낸 사람
  // 보낸 사람 프로필 사진: 방 상세의 참여자(+ 나간 1:1 상대)에서 찾는다. 나간 그룹 참여자는 이름 첫 글자
  const profileImageUrls = useMemo(() => {
    const map = new Map<number, string | null>();
    for (const u of [...room.members, ...(room.otherUser ? [room.otherUser] : [])]) map.set(u.id, u.profileImageUrl);
    return map;
  }, [room.members, room.otherUser]);

  // ── 읽음 ────────────────────────────────────────────
  const myLastRead = room.members.find((m) => m.id === userId)?.lastReadMessageId ?? 0;
  const sentReadRef = useRef(0);
  useEffect(() => {
    if (!newest || newest.id <= myLastRead || newest.id <= sentReadRef.current) return;
    sentReadRef.current = newest.id;
    markChatRead(room.id, newest.id).catch(() => {
      sentReadRef.current = 0; // 실패하면 다음 메시지 때 다시 시도
    });
  }, [newest, myLastRead, room.id]);

  // ── 스크롤 ──────────────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const topRef = useRef<HTMLDivElement>(null);
  const prevNewestIdRef = useRef<number | undefined>(undefined);
  const scrollbarHeldRef = useRef(false); // 스크롤바를 마우스로 쥐고 있을 수 있다

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !newest) return;
    const prevId = prevNewestIdRef.current;
    prevNewestIdRef.current = newest.id;
    if (stickRef.current || newest.sender?.id === userId) {
      el.scrollTop = 0;
    } else if (prevId !== undefined && prevId !== newest.id && !CSS.supports("overflow-anchor", "auto")) {
      // 브라우저가 위치를 잡아 주지 않으면 아래에 붙은 높이만큼 직접 올린다
      const bottomOf = (id: number) => el.querySelector(`[data-message-id="${id}"]`)?.getBoundingClientRect().bottom;
      const before = bottomOf(prevId);
      const after = bottomOf(newest.id);
      if (before !== undefined && after !== undefined) el.scrollTop -= after - before;
    }
  }, [newest, userId]);

  // 스크롤바를 쥔 채로 위에 메시지가 붙으면, 다음 마우스 움직임에 브라우저가 마우스 높이(맨 위)로 보낸다.
  // 스크롤바를 없앴다가 다시 만들어 끌기를 끊으면 읽던 위치에 남는다.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !scrollbarHeldRef.current) return;
    scrollbarHeldRef.current = false;
    const { scrollTop } = el;
    el.style.overflowY = "hidden";
    void el.offsetWidth; // 바로 반영시킨다
    el.style.overflowY = "";
    el.scrollTop = scrollTop;
  }, [oldestId]);

  // 이전 메시지 자동으로 이어 받기
  // 불러온 뒤에도 맨 위가 보이면(창이 크거나 메시지가 짧을 때) 다시 관찰을 시작해 이어서 받는다.
  const { hasNextPage, isFetching, fetchNextPage } = query;
  const loadingOlder = query.isFetchingNextPage || waitingToShow;
  const paused = failure.older || failure.refetch; // 실패하면 버튼을 누를 때까지 멈춘다
  useEffect(() => {
    const top = topRef.current;
    if (!top || !hasNextPage || isFetching || waitingToShow || paused) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false });
      },
      { root: scrollRef.current, rootMargin: `${LOAD_OLDER_MARGIN}px 0px 0px 0px` },
    );
    observer.observe(top);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, waitingToShow, paused, fetchNextPage]);

  // ── 수정·삭제 ───────────────────────────────────────
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);

  const update = useMutation({
    mutationFn: ({ id, content }: { id: number; content: string }) => updateChatMessage(room.id, id, content),
    onSuccess: (message) => {
      patchMessageInCache(queryClient, room.id, message.id, () => message);
      setEditingId(null);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteChatMessage(room.id, id),
    onSuccess: (_, id) => {
      patchMessageInCache(queryClient, room.id, id, (m) => ({ ...m, deleted: true, content: null, files: [] }));
      void queryClient.invalidateQueries({ queryKey: chatKeys.rooms() });
      setDeleting(null);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (query.isPending) return <div className="flex-1"><LoadingState /></div>;
  // 받아 둔 대화가 있으면 이어 받기·새로 받기가 실패해도 그대로 보여 준다
  if (query.isLoadingError) {
    return (
      <div className="flex-1 p-4">
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </div>
    );
  }

  return (
    <>
      {failure.refetch && (
        <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted px-3 py-1.5 text-xs">
          새 메시지를 불러오지 못했습니다.
          <Button variant="outline" size="xs" onClick={() => void query.refetch()} disabled={isFetching}>
            {isFetching && <Loader2 className="animate-spin" aria-hidden />}
            다시 시도
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget; // 위로 올리면 scrollTop이 음수가 된다
          lastScrollAtRef.current = performance.now();
          stickRef.current = -el.scrollTop < STICK_THRESHOLD;
        }}
        onPointerDown={(e) => {
          // 스크롤바는 내용 영역(clientWidth) 바깥이다. 스크롤바에서 뗄 때는 이벤트가 오지 않을 수 있어 다음 움직임에서 푼다.
          const el = e.currentTarget;
          scrollbarHeldRef.current = e.target === el && e.clientX - el.getBoundingClientRect().left >= el.clientWidth;
        }}
        onPointerMove={(e) => {
          if (e.buttons === 0) scrollbarHeldRef.current = false;
        }}
        onCopy={(e) => {
          const selection = window.getSelection();
          if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
          const text = buildChatCopyText(e.currentTarget, selection, messages);
          if (text === null) return;
          e.clipboardData.setData("text/plain", text);
          e.preventDefault();
        }}
        className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto"
        role="log"
        aria-label="대화 내용"
      >
        {/* mb-auto: 메시지가 적으면 위쪽부터 채운다 */}
        <div className="mb-auto px-3 py-2">
          {/* overflow-anchor 제외: 브라우저가 이 버튼을 기준으로 위치를 고정하면 맨 위에 머물러 끝까지 이어 받는다 */}
          {(hasNextPage || waitingToShow) && (
            <div ref={topRef} className="flex justify-center py-2 [overflow-anchor:none]">
              <Button variant="ghost" size="sm" onClick={() => void fetchNextPage({ cancelRefetch: false })} disabled={loadingOlder}>
                {loadingOlder && <Loader2 className="animate-spin" aria-hidden />}
                이전 메시지
              </Button>
            </div>
          )}
          {messages.length === 0 && <p className="py-16 text-center text-sm text-muted-foreground">첫 메시지를 보내 보세요.</p>}

          {messages.map((message, i) => {
            const prev = messages[i - 1];
            const showDate = !prev || messageDate(prev.createdAt) !== messageDate(message.createdAt);
            const mine = message.sender?.id === userId;
            const showName =
              !mine && message.type !== "SYSTEM" && (showDate || !prev || prev.type === "SYSTEM" || prev.sender?.id !== message.sender?.id);
            // 같은 사람이 같은 분에 이어 보냈으면 마지막 메시지에만 시각을 쓴다
            const next = messages[i + 1];
            const showTime = !next || !sameMinuteGroup(message, next);
            // 본인 메시지, 보낸 뒤 5분 이내: 텍스트는 수정·삭제, 파일은 삭제만 (이미지 묶음은 통째로)
            const deletable =
              mine && message.type !== "SYSTEM" && !message.deleted && now - new Date(message.createdAt).getTime() < CHAT_EDIT_LIMIT_MS;
            const editable = deletable && message.type === "TEXT";

            return (
              <Fragment key={message.id}>
                {showDate && (
                  <p data-copy-date={messageDate(message.createdAt)} className="my-3 text-center text-xs text-muted-foreground">
                    <span className="rounded-full bg-muted px-2.5 py-0.5">{messageDate(message.createdAt)}</span>
                  </p>
                )}
                {message.type === "SYSTEM" ? (
                  <p data-message-id={message.id} className="my-2 text-center text-xs text-muted-foreground select-none">{message.content}</p>
                ) : editingId === message.id ? (
                  <MessageEditForm
                    initial={message.content ?? ""}
                    pending={update.isPending}
                    onCancel={() => setEditingId(null)}
                    onSave={(content) => update.mutate({ id: message.id, content })}
                  />
                ) : (
                  <MessageBubble
                    message={message}
                    mine={mine}
                    showName={showName}
                    showTime={showTime}
                    senderImageUrl={message.sender ? profileImageUrls.get(message.sender.id) : undefined}
                    onSenderClick={setProfileUserId}
                    unread={unreadReaders(message, room.members)}
                    actions={
                      deletable ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              className="text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                              aria-label="메시지 메뉴"
                            >
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {editable && <DropdownMenuItem onSelect={() => setEditingId(message.id)}>수정</DropdownMenuItem>}
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(message)}>
                              삭제
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null
                    }
                  />
                )}
              </Fragment>
            );
          })}

          <ConfirmDialog
            open={deleting !== null}
            onOpenChange={(open) => !open && setDeleting(null)}
            title="메시지를 삭제할까요?"
            description="대화 상대에게도 '삭제된 메시지입니다'로 표시됩니다."
            confirmLabel="삭제"
            destructive
            pending={remove.isPending}
            onConfirm={() => deleting && remove.mutate(deleting.id)}
          />
          <ChatUserProfileDialog userId={profileUserId} onClose={() => setProfileUserId(null)} />
        </div>
      </div>
    </>
  );
}

// 말풍선: 내 메시지는 오른쪽(강조색), 상대는 왼쪽. 옆에 [안 읽은 사람 수] [수정됨] 시각
function MessageBubble({
  message,
  mine,
  showName,
  showTime,
  senderImageUrl,
  onSenderClick,
  unread,
  actions,
}: {
  message: ChatMessage;
  mine: boolean;
  showName: boolean;
  showTime: boolean;
  senderImageUrl: string | null | undefined;
  onSenderClick: (userId: number) => void;
  unread: number;
  actions: React.ReactNode;
}) {
  return (
    <div data-message-id={message.id} data-copy-message={message.id} className={cn("group mt-1 flex flex-col", mine ? "items-end" : "items-start", showName && "mt-3")}>
      {showName &&
        (message.sender ? (
          // 사진·이름을 누르면 보낸 사람 기본 정보 (조직도 사원 상세와 같은 창)
          <button
            type="button"
            onClick={() => onSenderClick(message.sender!.id)}
            className="mb-1 flex items-center gap-1.5 rounded-md px-1 text-xs text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`${message.sender.name} 정보 보기`}
          >
            <UserAvatar name={message.sender.name} imageUrl={senderImageUrl} className="size-6" />
            {message.sender.name}
          </button>
        ) : (
          <p className="mb-1 flex items-center gap-1.5 px-1 text-xs text-muted-foreground select-none">
            <UserAvatar name="?" imageUrl={null} className="size-6" />
            (알 수 없음)
          </p>
        ))}
      <div className={cn("flex max-w-[85%] items-end gap-1.5", mine && "flex-row-reverse")}>
        {message.type === "FILE" && !message.deleted ? (
          <ChatFileContent message={message} mine={mine} />
        ) : (
          <p
            data-copy-body
            className={cn(
              "rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap",
              message.deleted
                ? "border text-muted-foreground italic"
                : mine
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted",
            )}
          >
            {message.deleted ? "삭제된 메시지입니다" : message.content}
          </p>
        )}
        <span className={cn("flex shrink-0 flex-col pb-0.5 text-[11px] leading-tight text-muted-foreground select-none", mine ? "items-end" : "items-start")}>
          {unread > 0 && (
            <span className="font-medium text-primary">
              <span className="sr-only">읽지 않은 사람 </span>
              {unread}
            </span>
          )}
          {message.editedAt && !message.deleted && <span>수정됨</span>}
          {showTime && <time dateTime={message.createdAt}>{messageTime(message.createdAt)}</time>}
        </span>
        {actions}
      </div>
    </div>
  );
}

// 내 메시지 고치기 (Enter 저장 · Shift+Enter 줄바꿈 · Esc 취소)
function MessageEditForm({
  initial,
  pending,
  onCancel,
  onSave,
}: {
  initial: string;
  pending: boolean;
  onCancel: () => void;
  onSave: (content: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();

  const save = () => {
    if (!trimmed || pending) return;
    if (trimmed === initial.trim()) return onCancel();
    onSave(trimmed);
  };

  return (
    <div className="mt-1 ml-auto w-[85%] space-y-1.5">
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={CHAT_MESSAGE_MAX_LENGTH}
        rows={2}
        autoFocus
        aria-label="메시지 수정"
        className="min-h-0 resize-none text-sm"
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          }
        }}
      />
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="xs" onClick={onCancel} disabled={pending}>
          취소
        </Button>
        <Button size="xs" onClick={save} disabled={!trimmed || pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          저장
        </Button>
      </div>
    </div>
  );
}

// 현재 시각 (수정·삭제 5분 표시용, 렌더 중 Date.now()를 부르지 않으려고 state로 둔다)
function useNow(interval: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}
