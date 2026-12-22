"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as authApi from "@/services/api/auth";
import type { ChangePasswordInput, RegisterInput } from "@/services/api/auth";
import { fetchMe } from "@/services/api/users";
import type { CurrentUser } from "@/types/user";
import {
  refreshAccessToken,
  setAccessToken,
  setSessionExpiredHandler,
} from "@/services/api-client";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

// 이 탭에서 로그인한 적이 있다는 표시. 새로고침하면 메모리가 비어, 이것으로 로그인이 끊긴 사람과 처음 온 사람을 구분한다.
const SIGNED_IN_KEY = "signed-in";

// 저장소를 막아 둔 브라우저에서는 예외가 난다. 안내 문구만 빠지면 되므로 무시한다.
function markSignedIn(signedIn: boolean) {
  try {
    if (signedIn) sessionStorage.setItem(SIGNED_IN_KEY, "1");
    else sessionStorage.removeItem(SIGNED_IN_KEY);
  } catch {}
}

function wasSignedIn() {
  try {
    return sessionStorage.getItem(SIGNED_IN_KEY) !== null;
  } catch {
    return false;
  }
}

interface AuthContextValue {
  status: AuthStatus;
  sessionExpired: boolean; // 직접 로그아웃하지 않았는데 로그인이 끊김 (로그인 화면 안내용)
  user: CurrentUser | null;
  login: (empNo: string, password: string, rememberMe: boolean) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (input: ChangePasswordInput) => Promise<void>;
  setUser: (user: CurrentUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// 로그인 상태를 앱 전체가 공유한다.
// - 앱 시작(새로고침) 시: 쿠키의 refresh token으로 access token 재발급 → 내 정보 조회
// - access token은 api-client의 메모리 변수에, 사용자 정보는 이 Context에 둔다.
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUserState] = useState<CurrentUser | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUserState(null);
    setStatus("unauthenticated");
    queryClient.clear(); // 이전 사용자의 캐시가 남지 않도록
  }, [queryClient]);

  // 토큰을 받은 뒤 내 정보를 불러와 로그인 상태로 전환
  const loadUser = useCallback(async () => {
    const me = await fetchMe();
    setUserState(me);
    setStatus("authenticated");
    setSessionExpired(false);
    markSignedIn(true);
  }, []);

  // 앱 시작 시 1회: 새로고침하면 메모리의 access token이 사라지므로 쿠키로 재발급한다.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const token = await refreshAccessToken();
      if (cancelled) return;
      if (!token) {
        setSessionExpired(wasSignedIn());
        setStatus("unauthenticated");
        return;
      }
      try {
        await loadUser();
      } catch {
        if (!cancelled) clearSession();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadUser, clearSession]);

  // 사용 중에 재발급까지 실패하면(refresh 만료, 퇴사 처리 등) 로그아웃 상태로 전환
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setSessionExpired(wasSignedIn()); // 로그아웃 중에 겹친 요청의 401이면 false
      clearSession();
    });
    return () => setSessionExpiredHandler(null);
  }, [clearSession]);

  const login = useCallback(
    async (empNo: string, password: string, rememberMe: boolean) => {
      const { accessToken } = await authApi.login(empNo, password, rememberMe);
      setAccessToken(accessToken);
      await loadUser();
    },
    [loadUser],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const { accessToken } = await authApi.register(input);
      setAccessToken(accessToken);
      await loadUser();
    },
    [loadUser],
  );

  // 비밀번호를 바꾸면 기존 토큰이 모두 무효가 되어 응답의 새 access token으로 교체한다.
  // 토큰을 새로 받는 동작은 login·register와 같이 이곳에서만 처리한다.
  const changePassword = useCallback(async (input: ChangePasswordInput) => {
    const { accessToken } = await authApi.changePassword(input);
    setAccessToken(accessToken);
  }, []);

  const logout = useCallback(async () => {
    markSignedIn(false);
    try {
      await authApi.logout();
    } finally {
      // 서버 요청이 실패해도 화면에서는 로그아웃 처리한다.
      clearSession();
    }
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({ status, sessionExpired, user, login, register, logout, changePassword, setUser: setUserState }),
    [status, sessionExpired, user, login, register, logout, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth는 AuthProvider 안에서만 사용할 수 있습니다.");
  return ctx;
}
