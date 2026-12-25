"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/ErrorState";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { absoluteDateTime } from "@/lib/format";
import type { Assignment, StaffIssue } from "@/lib/types";
import { canHandOverWork } from "@/lib/transitions";
import { workflowRefresh } from "@/lib/workflowRefresh";
import { AssigneePicker } from "./AssigneePicker";

/** Who is doing the work, who it was escalated to, and every handover. Staff only. */
export function WorkAssignment({ issue, canHandOver }: { issue: StaffIssue; canHandOver: boolean }) {
  const { session, authed } = useAuth();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const assignment = useQuery({
    ...workflowRefresh,
    queryKey: ["staff", "assignment", issue.id, session?.userId],
    queryFn: () => authed((token) => request<Assignment>(`/issues/${issue.id}/assignment`, { token })),
    enabled: Boolean(session),
  });

  if (assignment.isError && !assignment.data) {
    return <ErrorState action="Loading who has this work" problem={(assignment.error as ApiError)?.problem} onRetry={() => void assignment.refetch()} />;
  }
  if (!assignment.data) return null;
  const { assigneeName, escalatedToName, changes } = assignment.data;

  return (
    <section className="mt-3 text-dense" aria-label="Who has this work">
      <p>
        {assigneeName ? <>Assigned to <strong className="font-semibold">{assigneeName}</strong></> : "Not assigned to anybody yet"}
        {escalatedToName && <> · Escalated to <strong className="font-semibold">{escalatedToName}</strong></>}
      </p>
      {done && <p role="status" className="mt-2">The work was handed over to {assigneeName}.</p>}

      {canHandOver && issue.departmentId && canHandOverWork(issue.status) && (
        <details className="mt-1" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
          <summary className="underline cursor-pointer">Give this work to somebody else</summary>
          {open && (
            <AssigneePicker
              issueId={issue.id}
              departmentId={issue.departmentId}
              handOverFrom={issue.assignedTo}
              onDone={() => { setOpen(false); setDone(true); }}
            />
          )}
        </details>
      )}

      {changes.length > 0 && (
        <details className="mt-1">
          <summary className="underline cursor-pointer">Handovers ({changes.length})</summary>
          <p className="mt-1 text-meta text-ink-muted">Only municipal staff can see this.</p>
          <ul className="mt-2 list-none p-0 m-0">
            {changes.map((change) => (
              <li key={change.createdAt} className="py-2">
                <p>{change.from ?? "Nobody"} → {change.to}</p>
                <p className="mt-1 break-words">{change.reason}</p>
                <p className="mt-1 text-meta text-ink-muted">By {change.by} · {absoluteDateTime(change.createdAt)}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
