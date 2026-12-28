"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/Button";
import { ConfirmButton } from "@/components/ConfirmButton";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { SectionTabs } from "@/components/SectionTabs";
import { StatusRule } from "@/components/StatusRule";
import { TicketRef } from "@/components/TicketRef";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { absoluteDateTime, ageLabel, metres, reporters } from "@/lib/format";
import { invalidateAfterModeration } from "@/lib/moderation";
import { useCategories, useIssue } from "@/lib/queries";
import { useSignIn } from "@/lib/signInDialog";
import { useCanAct } from "@/lib/canAct";
import { isMovable } from "@/lib/moderation";
import type { ModerationEntry, ModerationResult, PublicIssue, PublicReport, WardOption } from "@/lib/types";

const RECATEGORISABLE = ["NEW", "ACKNOWLEDGED"];
const SETTLED = ["RESOLVED", "CLOSED", "REJECTED"];

/**
 * Moderation view (blueprint 3.19): the one place a supervisor can recategorise,
 * reject or reassign the ward of any issue they are responsible for, with the
 * permanent log of what has been done to it.
 *
 * Every action here is checked again by the server, which is the authority; the
 * client only avoids offering what it already knows will be refused, and prints
 * the server's own sentence when one is.
 */
export default function ModerateIssuePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { session, initialising } = useAuth();
  const { openSignIn } = useSignIn();
  const issue = useIssue(id);
  const isSupervisor = session?.role === "SUPERVISOR" || session?.role === "ADMIN";
  const canAct = useCanAct(id, isSupervisor);

  if (initialising) {
    return (
      <PageShell>
        <LoadingState label="Checking your session" />
      </PageShell>
    );
  }

  if (!session || !isSupervisor) {
    return (
      <PageShell>
        <h1 className="text-display">Moderate a complaint</h1>
        <EmptyState
          message={
            session
              ? "Moderation is for supervisors and administrators."
              : "Sign in with a supervisor account to moderate complaints."
          }
          {...(session ? {} : { actionLabel: "Sign in", onAction: openSignIn })}
        />
      </PageShell>
    );
  }

  if (issue.isPending) {
    return (
      <PageShell>
        <LoadingState label="Loading the issue" />
      </PageShell>
    );
  }

  if (issue.isError || !issue.data) {
    return (
      <PageShell>
        <ErrorState
          action="Loading the issue"
          problem={(issue.error as ApiError)?.problem}
          onRetry={() => void issue.refetch()}
        />
      </PageShell>
    );
  }

  if (canAct === undefined) {
    return (
      <PageShell>
        <LoadingState label="Checking your access" />
      </PageShell>
    );
  }
  if (canAct === false) {
    return (
      <PageShell>
        <h1 className="text-display">Moderate a complaint</h1>
        <EmptyState message="This complaint belongs to another department or ward, so you cannot change it." actionLabel="Read the public record" actionHref={`/issues/${id}`} />
      </PageShell>
    );
  }

  return <Moderate i={issue.data} />;
}

function Moderate({ i }: { i: PublicIssue }) {
  const { session } = useAuth();
  const qc = useQueryClient();
  const movable = isMovable(i.status);
  // The new category can belong to another department. This person may then no
  // longer open the complaint, so the tools leave the page before anything is
  // loaded again; otherwise the success is followed by permission errors.
  const [tool, setTool] = useState("place");
  const [movedTo, setMovedTo] = useState<{ name: string; away: boolean } | null>(null);
  useEffect(() => { if (movedTo) invalidateAfterModeration(qc); }, [movedTo, qc]);
  if (movedTo?.away) return (
    <PageShell>
      <h1 className="text-display">Category changed</h1>
      <p role="status" className="mt-3 text-body">
        {i.publicRef} is now <strong>{movedTo.name}</strong>. The department that looks after that category has it
        from here.
      </p>
      <p className="mt-4 flex flex-wrap gap-3">
        <Link href="/work?view=assignments" className="ui-button">Back to complaints</Link>
        <Link href={`/issues/${i.id}`} className="ui-button" data-variant="secondary">See the complaint</Link>
      </p>
    </PageShell>
  );
  return (
    <PageShell wide>
      <header className="tool-head">
      <p className="text-meta">
        <Link href={`/work?view=assignments&issue=${i.id}`} className="underline text-ink">
          ← Back to complaints
        </Link>
      </p>
      <h1 className="text-display">Moderate this complaint</h1>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <TicketRef publicRef={i.publicRef} issueId={i.id} />
        <StatusRule status={i.status} audience="staff" />
      </div>
      <p className="text-dense text-ink-muted">
        {i.categoryName} · {i.wardName} · {reporters(i.distinctReporterCount)} across {i.reportCount} report
        {i.reportCount === 1 ? "" : "s"} · {ageLabel(i.firstReportedAt)}
      </p>
      <p className="text-meta text-ink-muted">
        Nothing here deletes a report. Every change is recorded with who made it.
      </p>
      </header>

      <SectionTabs label="Moderation tools" prefix="moderation" items={TOOLS} current={tool} onChange={setTool} />
      {TOOLS.map(({ id }) => (
        <div key={id} id={`moderation-panel-${id}`} role="tabpanel" aria-labelledby={`moderation-tab-${id}`}
          hidden={tool !== id} tabIndex={0} className="workspace-scroll">
          {id === "place" && (
            <div className="moderation-tools">
              <div>
                {movedTo && <Notice text={`Category changed to ${movedTo.name}.`} />}
                <Recategorise key={i.categoryCode} i={i} allowed={RECATEGORISABLE.includes(i.status)}
                  onMoved={(name, sameDepartment) => setMovedTo({ name, away: session?.role !== "ADMIN" && !sameDepartment })} />
              </div>
              <ReassignWard i={i} allowed={movable} />
            </div>
          )}
          {id === "reject" && <Reject i={i} allowed={!SETTLED.includes(i.status)} />}
          {id === "group" && (
            <section>
              <h2 className="text-heading">Split or merge</h2>
              <p className="mt-1 text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
                Move some reports to a new complaint, or join a duplicate to this one. You see a preview first.
              </p>
              <p className="mt-3">
                {movable ? (
                  <Link href={`/supervisor/issues/${i.id}/cluster`} className="ui-button" data-variant="secondary">
                    Open split or merge
                  </Link>
                ) : (
                  <span className="text-dense text-ink-muted">
                    Possible only while the complaint is open and not waiting for reporters to check a repair.
                  </span>
                )}
              </p>
            </section>
          )}
          {id === "text" && <Redactions i={i} />}
          {id === "log" && <ModerationLog issueId={i.id} />}
        </div>
      ))}
    </PageShell>
  );
}

const TOOLS = [
  { id: "place", label: "Category and ward" },
  { id: "reject", label: "Reject" },
  { id: "group", label: "Split or merge" },
  { id: "text", label: "Public descriptions" },
  { id: "log", label: "Changes made" },
];

function Redactions({ i }: { i: PublicIssue }) {
  const reports = useQuery({
    queryKey: ["issue", "reports", i.id],
    queryFn: () => request<PublicReport[]>(`/public/issues/${i.id}/reports`),
    staleTime: 0,
  });
  return (
    <section>
      <h2 className="text-heading">Public descriptions</h2>
      <p className="mt-1 text-dense text-ink-muted">
        Hide text that names or harms somebody. The original stays in the record, with your reason.
      </p>
      {reports.isPending && <LoadingState label="Loading descriptions" />}
      {reports.isError && <ErrorState action="Loading descriptions" problem={(reports.error as ApiError)?.problem} />}
      {reports.data && (
        <ol className="mt-3 list-none p-0 border-t border-rule">
          {reports.data.map((report) => <RedactionRow key={report.id} issue={i} report={report} />)}
        </ol>
      )}
    </section>
  );
}

function RedactionRow({ issue, report }: { issue: PublicIssue; report: PublicReport }) {
  const act = useAct(issue);
  const [reason, setReason] = useState("");
  const alreadyRedacted = report.description === "[Description removed by a supervisor]";
  return (
    <li className="border-b border-rule py-3">
      <p className="text-dense">Report {report.sequence}: {report.description || "No description."}</p>
      {report.description && !alreadyRedacted && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex min-w-64 flex-col gap-1 text-meta">
            Why hide it? At least 10 characters. Kept in the staff log.
            <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500}
              className="bg-surface-raised text-body text-ink border border-rule px-3"
              style={{ minHeight: "var(--hit-min)", borderRadius: "var(--radius)" }} />
          </label>
          <Button variant="secondary" disabled={reason.trim().length < 10 || act.isPending}
            onClick={() => act.mutate({
              path: `/supervisor/issues/${issue.id}/reports/${report.id}/redact`,
              body: { reason: reason.trim() },
            })}>
            {act.isPending ? "Hiding…" : "Hide this text"}
          </Button>
        </div>
      )}
      {act.isSuccess && <Notice text="Hidden from the public pages." />}
      {act.isError && <ErrorState action="Hiding the description" problem={(act.error as ApiError)?.problem} />}
    </li>
  );
}

function useAct(i: PublicIssue, refresh = true) {
  const { authed } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { path: string; body: unknown }) =>
      authed((token) => request<ModerationResult | unknown>(a.path, { method: "POST", token, body: a.body })),
    onSuccess: () => { if (refresh) invalidateAfterModeration(qc); },
    meta: { issueId: i.id },
  });
}

function Notice({ text }: { text: string }) {
  return (
    <p role="status" className="mt-3 text-dense border-l-4 border-ink pl-3">
      {text}
    </p>
  );
}

function Unavailable({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-dense text-ink-muted" style={{ maxWidth: "var(--measure-prose)" }}>{children}</p>;
}

function Recategorise({ i, allowed, onMoved }: { i: PublicIssue; allowed: boolean; onMoved: (name: string, sameDepartment: boolean) => void }) {
  const categories = useCategories();
  const act = useAct(i, false);
  const [code, setCode] = useState("");

  return (
    <section>
      <h2 className="text-heading">Change the category</h2>
      <p className="mt-1 text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
        The complaint keeps its number and its reports, and moves to the department that looks after the new
        category.
      </p>
      {!allowed ? (
        <Unavailable>
          Possible only before work is assigned. Changing it later would move the job to another department.
        </Unavailable>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-meta">
            New category
            <select value={code} onChange={(e) => setCode(e.target.value)}
              className="bg-surface-raised text-body text-ink border border-rule px-3"
              style={{ minHeight: "var(--hit-min)", borderRadius: "var(--radius)" }}>
              <option value="">Choose…</option>
              {categories.data?.filter((c) => c.code !== i.categoryCode).map((c) => (
                <option key={c.code} value={c.code}>{c.displayName}</option>
              ))}
            </select>
          </label>
          <Button disabled={!code || act.isPending}
            onClick={() => act.mutate({ path: `/supervisor/issues/${i.id}/recategorise`, body: { categoryCode: code } }, {
              onSuccess: () => {
                const of = (wanted: string) => categories.data?.find((c) => c.code === wanted);
                onMoved(of(code)?.displayName ?? code, of(code)?.departmentId === of(i.categoryCode)?.departmentId);
              },
            })}>
            {act.isPending ? "Saving…" : "Change category"}
          </Button>
        </div>
      )}
      {act.isError && <ErrorState action="Changing the category" problem={(act.error as ApiError)?.problem} />}
    </section>
  );
}

function ReassignWard({ i, allowed }: { i: PublicIssue; allowed: boolean }) {
  const { authed, session } = useAuth();
  const act = useAct(i);
  const [wardId, setWardId] = useState("");
  const [note, setNote] = useState("");

  const options = useQuery({
    queryKey: ["supervisor", "ward-options", i.id, session?.userId, i.wardId],
    queryFn: () => authed((token) => request<WardOption[]>(`/supervisor/issues/${i.id}/ward-options`, { token })),
    enabled: allowed,
    staleTime: 30_000,
  });

  return (
    <section>
      <h2 className="text-heading">Change the ward</h2>
      <p className="mt-1 text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
        For a pin on the wrong side of a ward line. The ward decides which officer late work goes to. The
        reports keep their own locations.
      </p>
      {!allowed ? (
        <Unavailable>Possible only while the complaint is open and not waiting for reporters to check a repair.</Unavailable>
      ) : (
        <>
          {options.isPending && <LoadingState label="Finding nearby wards" />}
          {options.isError && <ErrorState action="Finding nearby wards" problem={(options.error as ApiError)?.problem} />}
          {options.data && (
            <div className="mt-3 flex flex-col gap-3" style={{ maxWidth: 520 }}>
              <label className="flex flex-col gap-1 text-meta">
                Move to
                <select value={wardId} onChange={(e) => setWardId(e.target.value)}
                  className="bg-surface-raised text-body text-ink border border-rule px-3"
                  style={{ minHeight: "var(--hit-min)", borderRadius: "var(--radius)" }}>
                  <option value="">Choose a ward…</option>
                  {options.data.map((w) => (
                    <option key={w.id} value={w.id} disabled={w.current || !w.allowed}>
                      {w.name}
                      {w.current ? " (current)" : w.distanceM === 0 ? "" : ` – ${metres(w.distanceM)} away`}
                      {!w.current && !w.allowed ? " – too far" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-meta">
                Note (optional). Kept in the staff log.
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
                  className="bg-surface-raised text-body text-ink border border-rule px-3"
                  style={{ minHeight: "var(--hit-min)", borderRadius: "var(--radius)" }} />
              </label>
              <div>
                <Button disabled={!wardId || act.isPending}
                  onClick={() => act.mutate({
                    path: `/supervisor/issues/${i.id}/reassign-ward`,
                    body: { wardId, ...(note.trim() ? { note: note.trim() } : {}) },
                  })}>
                  {act.isPending ? "Saving…" : "Change ward"}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      {act.isSuccess && <Notice text="Ward changed." />}
      {act.isError && <ErrorState action="Changing the ward" problem={(act.error as ApiError)?.problem} />}
    </section>
  );
}

function Reject({ i, allowed }: { i: PublicIssue; allowed: boolean }) {
  const act = useAct(i);
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();

  return (
    <section>
      <h2 className="text-heading">Reject</h2>
      <p className="mt-1 text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
        For something that is not a real problem the city can fix. This ends the complaint and cannot be undone.
      </p>
      {!allowed ? (
        <Unavailable>This complaint is already finished.</Unavailable>
      ) : (
        <div className="mt-3" style={{ maxWidth: "var(--measure-prose)" }}>
          <label className="flex flex-col gap-1 text-meta">
            Reason. Sent to everyone who reported it, and shown publicly.
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={2000}
              className="bg-surface-raised text-body text-ink border border-rule px-3 py-2"
              style={{ borderRadius: "var(--radius)" }} />
          </label>
          <p className="mt-1 text-meta text-ink-muted">{trimmed.length < 20 ? `At least 20 characters, ${20 - trimmed.length} more needed.` : "Long enough."}</p>
          <div className="mt-2">
            <ConfirmButton label="Reject this complaint" confirmLabel="Yes, reject it" busyLabel="Rejecting…"
              question={`Reject ${i.publicRef}? ${reporters(i.distinctReporterCount)} will be told, and it cannot be undone.`}
              busy={act.isPending} disabled={trimmed.length < 20}
              onConfirm={() => act.mutate({ path: `/issues/${i.id}/reject`, body: { reason: trimmed } })} />
          </div>
        </div>
      )}
      {act.isSuccess && <Notice text="Rejected. Everyone who reported it has been told why." />}
      {act.isError && <ErrorState action="Rejecting" problem={(act.error as ApiError)?.problem} />}
    </section>
  );
}

const ACTION_WORD: Record<ModerationEntry["action"], string> = {
  CONFIRM: "Grouping confirmed",
  SPLIT: "Split",
  MERGE: "Merged",
  RECATEGORISE: "Category changed",
  REASSIGN_WARD: "Ward changed",
  REDACT: "Description hidden",
};

function describe(e: ModerationEntry): string {
  const d = e.detail as Record<string, unknown>;
  if (e.action === "REASSIGN_WARD") return `${String(d.fromWard ?? "?")} → ${String(d.toWard ?? "?")}`;
  if (e.action === "RECATEGORISE") return `${String(d.fromCategory ?? "?")} → ${String(d.toCategory ?? "?")}`;
  return "";
}

function ModerationLog({ issueId }: { issueId: string }) {
  const { authed, session } = useAuth();
  const log = useQuery({
    queryKey: ["supervisor", "moderation", issueId, session?.userId],
    queryFn: () => authed((token) => request<ModerationEntry[]>(`/supervisor/issues/${issueId}/moderation`, { token })),
    staleTime: 0,
  });

  return (
    <section>
      <h2 className="text-heading">Changes made here</h2>
      {log.isPending && <LoadingState label="Loading the log" />}
      {log.isError && <ErrorState action="Loading the log" problem={(log.error as ApiError)?.problem} />}
      {log.data && log.data.length === 0 && <p className="mt-2 text-dense text-ink-muted">Nothing has been changed yet.</p>}
      {log.data && log.data.length > 0 && (
        <ol className="mt-3 list-none p-0 border-t border-rule">
          {log.data.map((e) => (
            <li key={e.id} className="border-b border-rule py-3">
              <div className="flex flex-wrap items-baseline gap-x-4">
                <strong className="text-body">{ACTION_WORD[e.action]}</strong>
                <span className="text-meta text-ink-muted">by {e.actorRole.toLowerCase()}</span>
                <span className="ml-auto text-meta text-ink-muted">{absoluteDateTime(e.createdAt)}</span>
              </div>
              {describe(e) && <p className="mt-1 text-dense">{describe(e)}</p>}
              {e.note && <p className="mt-1 text-dense text-ink-muted">{e.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
