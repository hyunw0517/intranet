"use client";

import { useEffect, useState } from "react";
import { hashKey, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import {
  fetchChatMessages,
  fetchChatRoom,
  fetchChatRoomFiles,
  fetchChatRooms,
  fetchChatUnreadTotal,
  searchChatUsers,
  type ChatMessage,
  type ChatRoomDetail,
} from "@/services/api/chats";
import { fetchDirectoryUser } from "@/services/api/org-chart";
import type { CursorResult } from "@/types/pagination";

// 채팅 queryKey - 모두 "chats" 접두사라 다시 연결할 때 한 번에 새로 받을 수 있다.
export const chatKeys = {
  all: ["chats"] as const,
  rooms: () => [...chatKeys.all, "rooms"] as const,
  unreadTotal: () => [...chatKeys.all, "unread-total"] as const,
  room: (roomId: number) => [...chatKeys.all, "room", roomId] as const,
  messages: (roomId: number) => [...chatKeys.all, "messages", roomId] as const,
  files: (roomId: number) => [...chatKeys.all, "files", roomId] as const,
  users: (search: string) => [...chatKeys.all, "users", search] as const,
  profile: (userId: number) => [...chatKeys.all, "profile", userId] as const,
};

// 보낸 사람 기본 정보 (메시지 위 사진·이름을 눌렀을 때) - 조직도의 사원 한 명 API를 쓴다
export function useChatUserProfile(userId: number | null) {
  return useQuery({
    queryKey: chatKeys.profile(userId ?? 0),
    queryFn: () => fetchDirectoryUser(userId!),
    enabled: userId !== null,
    retry: false, // 퇴사 등으로 404면 다시 시도하지 않는다
  });
}

// 헤더 배지: 전체 안 읽은 수
// 소켓 이벤트가 무효화하고, 소켓이 끊긴 동안을 대비해 창으로 돌아올 때도 다시 받는다.
export function useChatUnreadTotal(enabled: boolean) {
  return useQuery({
    queryKey: chatKeys.unreadTotal(),
    queryFn: fetchChatUnreadTotal,
    enabled,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

// 내 채팅방 목록 (최근 메시지 순, 방별 안 읽은 수)
export function useChatRooms(enabled: boolean) {
  return useQuery({ queryKey: chatKeys.rooms(), queryFn: fetchChatRooms, enabled });
}

// 방 상세 (참여자별 lastReadMessageId → 메시지별 안 읽은 사람 수)
export function useChatRoom(roomId: number) {
  return useQuery({ queryKey: chatKeys.room(roomId), queryFn: () => fetchChatRoom(roomId) });
}

const MESSAGE_PAGE_SIZE = 30;

// 메시지 (최신순 커서, 위로 올리면 이어 받기)
// 캐시는 서버 순서대로 두고 화면이 뒤집어 그린다.
// 새 메시지·수정·삭제는 소켓 이벤트로 캐시를 직접 고친다 (다시 받으면 깜빡이고 스크롤이 튄다).
export function useChatMessages(roomId: number) {
  return useInfiniteQuery({
    queryKey: chatKeys.messages(roomId),
    queryFn: ({ pageParam }) => fetchChatMessages(roomId, { cursor: pageParam, take: MESSAGE_PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor ?? undefined,
    staleTime: Infinity, // 소켓이 최신으로 유지한다. 다시 연결되면 chatKeys.all 무효화로 새로 받는다.
  });
}

// 대화를 보는 동안 메시지 요청이 실패했는지 (older = 이전 메시지 이어 받기, refetch = 다시 연결된 뒤 새로 받기)
// 쿼리의 오류 상태는 소켓 메시지로 캐시를 고치면 지워지므로 따로 기억하고, 같은 요청이 성공해야 풀린다.
export function useChatMessagesFailure(roomId: number) {
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState({ older: false, refetch: false });

  useEffect(() => {
    const hash = hashKey(chatKeys.messages(roomId));
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.query.queryHash !== hash) return;
      const { action } = event;
      const failed = action.type === "error";
      if (!failed && (action.type !== "success" || action.manual)) return; // manual = 캐시 직접 수정
      const kind = event.query.state.fetchMeta?.fetchMore ? "older" : "refetch";
      setFailure((prev) => (prev[kind] === failed ? prev : { ...prev, [kind]: failed }));
    });
  }, [queryClient, roomId]);

  return failure;
}

// 파일 보관함 (최신순, [더 보기]로 이어 받기)
// 파일 메시지가 오거나 지워지면 소켓 이벤트가 이 키를 무효화한다(use-chat-socket).
const FILE_PAGE_SIZE = 30;

export function useChatRoomFiles(roomId: number) {
  return useInfiniteQuery({
    queryKey: chatKeys.files(roomId),
    queryFn: ({ pageParam }) => fetchChatRoomFiles(roomId, { cursor: pageParam, take: FILE_PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor ?? undefined,
  });
}

// 채팅 상대 검색 (새 채팅·초대)
export function useChatUserSearch(search: string) {
  return useQuery({ queryKey: chatKeys.users(search), queryFn: () => searchChatUsers(search) });
}

// ── 메시지 캐시 직접 수정 (소켓 이벤트·보내기 응답) ──────────────────

type MessagePages = InfiniteData<CursorResult<ChatMessage>, string | undefined>;

// 이어 받는 중이면 요청을 시작할 때의 캐시에 새 페이지를 붙인 값이 나중에 덮어써서, 그사이 고친 내용이 사라진다.
// 그래서 요청이 끝난 뒤 한 번 더 적용한다 (update는 두 번 적용해도 결과가 같아야 한다).
function updateMessages(queryClient: QueryClient, roomId: number, update: (data: MessagePages) => MessagePages) {
  const queryKey = chatKeys.messages(roomId);
  const apply = () => queryClient.setQueryData<MessagePages>(queryKey, (data) => data && update(data));
  apply();

  const query = queryClient.getQueryCache().find({ queryKey });
  if (query?.state.fetchStatus !== "idle") void query?.promise?.catch(() => undefined).then(apply);
}

// 새 메시지를 맨 앞(최신)에 넣는다. 보내기 응답과 소켓 푸시가 둘 다 오므로 이미 있으면 넣지 않는다.
// 아직 그 방을 연 적이 없어 캐시가 없으면 아무것도 하지 않는다(열 때 처음부터 받는다).
export function addMessageToCache(queryClient: QueryClient, message: ChatMessage) {
  updateMessages(queryClient, message.roomId, (data) => {
    if (data.pages.length === 0) return data;
    if (data.pages.some((page) => page.data.some((m) => m.id === message.id))) return data;
    const [first, ...rest] = data.pages;
    return { ...data, pages: [{ ...first, data: [message, ...first.data] }, ...rest] };
  });
}

// 수정·삭제된 메시지를 제자리에서 바꾼다.
export function patchMessageInCache(
  queryClient: QueryClient,
  roomId: number,
  messageId: number,
  patch: (message: ChatMessage) => ChatMessage,
) {
  updateMessages(queryClient, roomId, (data) => ({
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      data: page.data.map((m) => (m.id === messageId ? patch(m) : m)),
    })),
  }));
}

// 누가 어디까지 읽었는지 (room:read) → 방 상세의 참여자 값만 바꾼다. 값은 앞으로만 움직인다.
export function patchReadInCache(queryClient: QueryClient, roomId: number, userId: number, lastReadMessageId: number) {
  queryClient.setQueryData<ChatRoomDetail>(chatKeys.room(roomId), (room) => {
    if (!room) return room;
    return {
      ...room,
      members: room.members.map((m) =>
        m.id === userId && (m.lastReadMessageId ?? 0) < lastReadMessageId ? { ...m, lastReadMessageId } : m,
      ),
    };
  });
}
