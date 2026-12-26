"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "./api";
import { runAuthenticated, type AuthenticatedRequest } from "./authenticatedRequest";
import { readRefresh } from "./sessionRefresh";
import { isUnreachable, markAwake, markWaking, WAKE_DELAYS_MS } from "./serverWake";
import { useQueryClient } from "@tanstack/react-query";

/** Tells the other tabs of this browser who is signed in now. The cookie is shared; the token in memory is not. */
const announce = (userId: string | null) => {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel("ct-auth");
  channel.postMessage({ userId });
  channel.close();
};

/**
 * Authentication.
 *
 * The access token lives HERE -- in React state, in memory, for the life of the
 * tab -- and nowhere else. Blueprint §6 rules out localStorage and
 * sessionStorage, and the reason is that both are readable by any injected
 * script. The refresh token is in an httpOnly cookie that this code cannot
 * read even if it wanted to, set by the route handlers under /api/auth.
 *
 * The cost of that choice is one silent refresh on every page load, which is
 * what `useEffect` below does. That is a real cost and it is the right trade:
 * a reload that takes one extra round trip is better than a token that survives
 * in a store an attacker can read.
 */

export type Role = "CITIZEN" | "STAFF" | "SUPERVISOR" | "ADMIN";

export interface Session {
  accessToken: string;
  userId: string;
  fullName: string;
  role: Role;
}

interface AuthValue {
  session: Session | null;
  /** True until the first silent refresh settles, so guards do not flash. */
  initialising: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  signOut: () => Promise<void>;
  /** Runs a request with the access token, refreshing once on a 401. */
  authed: AuthenticatedRequest;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [initialising, setInitialising] = useState(true);

  // A single in-flight refresh, shared. Without this, a page that fires four
  // authenticated queries at once and gets four 401s would start four
  // refreshes, and each rotates the cookie -- so three of them would present a
  // token the server has already replaced.
  const refreshInFlight = useRef<Promise<Session | null> | null>(null);

  const refresh = useCallback(async (): Promise<Session | null> => {
    if (refreshInFlight.current) return refreshInFlight.current;

    const attempt = (async () => {
      try {
        const rotate = () => fetch("/api/auth/refresh", { method: "POST" });
        // Cookies are shared between tabs. Serialize rotation across the origin.
        const res = navigator.locks
          ? await navigator.locks.request("ct-auth-cookie", rotate)
          : await rotate();
        // Null means nobody is signed in. An outage throws instead and leaves
        // the session alone: it says nothing about who is signed in.
        const next = await readRefresh<Session>(res);
        if (next) markAwake();
        setSession(next);
        return next;
      } finally {
        refreshInFlight.current = null;
      }
    })();

    refreshInFlight.current = attempt;
    return attempt;
  }, []);

  useEffect(() => {
    // One silent refresh on mount. A visitor with no cookie gets a 204 here,
    // which is the ordinary anonymous case and not an error. If the server is
    // still starting, wait for it: the cookie may well be valid.
    let live = true;
    void (async () => {
      for (const delay of [...WAKE_DELAYS_MS.slice(0, 4), null]) {
        try {
          await refresh();
          break;
        } catch (error) {
          const outage = isUnreachable(error) || (error instanceof ApiError && error.status === 503);
          if (!live || !outage || delay === null) break;
          markWaking();
          await new Promise((resolve) => setTimeout(resolve, delay));
          if (!live) return;
        }
      }
      if (live) setInitialising(false);
    })();
    return () => {
      live = false;
    };
  }, [refresh]);

  const userId = session?.userId ?? null;
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("ct-auth");
    channel.onmessage = (event: MessageEvent<{ userId: string | null }>) => {
      if (event.data.userId === userId) return;
      queryClient.clear();
      setSession(null);
      if (event.data.userId) void refresh().catch(() => {});
    };
    return () => channel.close();
  }, [userId, queryClient, refresh]);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const problem = await res.json().catch(() => null);
      throw new ApiError(res.status, problem);
    }
    const next = (await res.json()) as Session;
    queryClient.clear();
    setSession(next);
    announce(next.userId);
  }, [queryClient]);

  const register = useCallback(async (input: RegisterInput) => {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const problem = await res.json().catch(() => null);
      throw new ApiError(res.status, problem);
    }
    const next = (await res.json()) as Session;
    queryClient.clear();
    setSession(next);
    announce(next.userId);
  }, [queryClient]);

  const signOut = useCallback(async () => {
    const logout = () => fetch("/api/auth/logout", { method: "POST" });
    const res = navigator.locks ? await navigator.locks.request("ct-auth-cookie", logout) : await logout();
    if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
    queryClient.clear();
    setSession(null);
    announce(null);
    // Every role leaves its current workspace on logout. A fresh document also
    // drops the previous page's in-memory authenticated state and cached UI.
    window.location.replace("/dashboard");
  }, [queryClient]);

  const authed = useCallback(
    <T,>(run: (token: string) => Promise<T>, expectedUserId?: string): Promise<T> =>
      runAuthenticated(session, refresh, run, expectedUserId),
    [session, refresh],
  );

  const value = useMemo(
    () => ({ session, initialising, signIn, register, signOut, authed }),
    [session, initialising, signIn, register, signOut, authed],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
