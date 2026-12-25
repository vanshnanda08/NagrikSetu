"use client";

import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/ErrorState";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { absoluteDateTime } from "@/lib/format";
import type { VerificationNote } from "@/lib/types";
import { workflowRefresh } from "@/lib/workflowRefresh";

/** What reporters wrote when they said a repair had not worked. Staff only, and without names. */
export function VerificationNotes({ issueId }: { issueId: string }) {
  const { session, authed } = useAuth();
  const notes = useQuery({
    ...workflowRefresh,
    queryKey: ["staff", "verification-notes", issueId, session?.userId],
    queryFn: () => authed((token) => request<VerificationNote[]>(`/issues/${issueId}/verification-notes`, { token })),
    enabled: Boolean(session),
  });

  if (notes.isError && !notes.data) {
    return <ErrorState action="Loading what reporters said about the repair" problem={(notes.error as ApiError)?.problem} onRetry={() => void notes.refetch()} />;
  }
  if (!notes.data?.length) return null;

  return (
    <section className="mt-5 border-t border-rule pt-4" aria-labelledby="verification-notes">
      <h3 id="verification-notes" className="text-heading">What reporters say is still wrong</h3>
      <p className="mt-1 text-meta text-ink-muted">Only municipal staff can see this. Names are not shown.</p>
      <ul className="mt-3 list-none p-0 m-0">
        {notes.data.map((item, index) => (
          <li key={`${item.createdAt}-${index}`} className="py-2">
            <p className="text-body whitespace-pre-wrap break-words">{item.note}</p>
            <p className="mt-1 text-meta text-ink-muted">After repair {item.round} · {absoluteDateTime(item.createdAt)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
