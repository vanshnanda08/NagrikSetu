"use client";

import { useQuery } from "@tanstack/react-query";
import { request } from "./api";
import { useAuth } from "./auth";

/**
 * Whether the signed-in person may work on this complaint: their department and ward, not only their role.
 * `undefined` while asking. The server checks every action again; this only avoids offering what it will refuse.
 */
export function useCanAct(issueId: string, enabled: boolean): boolean | undefined {
  const { authed, session } = useAuth();
  const access = useQuery({
    queryKey: ["can-act", issueId, session?.userId],
    queryFn: () => authed((token) => request<{ canAct: boolean }>(`/issues/${issueId}/access`, { token })),
    enabled: enabled && Boolean(session),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (access.data !== undefined) return access.data.canAct;
  // No answer, for example from a server that is still on the older version: offer the tools and let the server decide.
  return access.isError ? true : undefined;
}
