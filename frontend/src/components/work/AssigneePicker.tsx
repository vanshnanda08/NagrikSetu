"use client";

import { workflowRefresh } from "@/lib/workflowRefresh";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { invalidateAfterModeration } from "@/lib/moderation";
import type { Member } from "@/lib/types";

/** The server's own minimum (ReassignRequest). */
const MIN_HANDOVER_REASON = 20;

interface AssigneePickerProps {
  issueId: string;
  departmentId: string;
  /** Set when the work is moving to somebody else: who has it now, or null for nobody. */
  handOverFrom?: string | null;
  onDone?: (name: string) => void;
}

/** Chooses who does the work: the first time, or when it has to move to another person. */
export function AssigneePicker({ issueId, departmentId, handOverFrom, onDone }: AssigneePickerProps) {
  const handOver = handOverFrom !== undefined;
  const { authed, session } = useAuth();
  const qc = useQueryClient();
  const [assignee, setAssignee] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const reasonLeft = handOver ? Math.max(0, MIN_HANDOVER_REASON - note.trim().length) : 0;

  const members = useQuery({
    ...workflowRefresh,
    queryKey: ["supervisor", "members", departmentId, issueId, session?.userId],
    queryFn: () => authed((token) => request<Member[]>(`/supervisor/departments/${departmentId}/members?issueId=${issueId}`, { token })),
    staleTime: 30_000,
  });

  const assign = useMutation({
    mutationFn: () =>
      authed((token) =>
        handOver
          ? request(`/issues/${issueId}/reassign`, { method: "POST", token, body: { assigneeId: assignee, reason: note.trim() } })
          : request(`/issues/${issueId}/assign`, { method: "POST", token, body: { assigneeId: assignee, note: note.trim() || undefined } }),
      ),
    onSuccess: () => {
      invalidateAfterModeration(qc);
      onDone?.(choices?.find((member) => member.id === assignee)?.fullName ?? "them");
    },
  });

  const choices = members.data?.filter((member) => member.id !== handOverFrom);

  return (
    <div className={handOver ? "mt-2" : "work-assign mt-2"} style={{ maxWidth: 560 }}>
      {members.isPending && <LoadingState label="Loading the department" />}
      {members.isError && <ErrorState action="Loading the department" problem={(members.error as ApiError)?.problem} onRetry={() => void members.refetch()} />}
      {choices?.length === 0 && (
        <p className="text-dense">{handOver ? "Nobody else in this department can take this work." : "Nobody in this department can be assigned work yet."}</p>
      )}
      {choices && choices.length > 0 && (
        <fieldset className="border-0 p-0 m-0">
          <legend className="text-meta text-ink-muted mb-1">{handOver ? "Give the work to" : "Assign to"}</legend>
          <ul className="list-none p-0 m-0 border-t border-rule">
            {choices.map((m) => (
              <li key={m.id} className="border-b border-rule">
                <label className="flex items-center gap-3 py-2 cursor-pointer" style={{ minHeight: "var(--hit-min)" }}>
                  <input
                    type="radio"
                    name={`assignee-${issueId}`}
                    className="w-5 h-5"
                    checked={assignee === m.id}
                    onChange={() => setAssignee(m.id)}
                  />
                  <span className="text-dense">{m.fullName}</span>
                  <span className="text-meta text-ink-muted">
                    {m.role === "SUPERVISOR" ? "supervisor" : "crew"}
                    {m.wardName ? ` · ${m.wardName}` : ""} · {m.openAssigned} open
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className="mt-3">
        {handOver ? (
          <TextField
            label="Why is it moving?"
            hint={`At least ${MIN_HANDOVER_REASON} characters${reasonLeft && note.trim() ? `, ${reasonLeft} more needed` : ""}. Only municipal staff can see this.`}
            value={note}
            maxLength={2000}
            required
            onChange={(e) => setNote(e.target.value)}
          />
        ) : (
          <TextField label="Note (optional)" hint="Shown publicly in the complaint’s history." value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        )}
      </div>
      <div className={handOver ? "mt-3" : "work-main-action mt-3"}>
        <Button disabled={!choices?.some(member => member.id === assignee) || reasonLeft > 0 || members.isFetching || assign.isPending} onClick={() => assign.mutate()}>
          {assign.isPending ? "Saving…" : handOver ? "Hand over the work" : "Assign"}
        </Button>
      </div>
      {assign.isError && <ErrorState action={handOver ? "Handing over the work" : "Assigning"} problem={(assign.error as ApiError)?.problem} />}
    </div>
  );
}
