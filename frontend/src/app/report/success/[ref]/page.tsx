"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { workflowRefresh } from "@/lib/workflowRefresh";
import { PageShell } from "@/components/PageShell";
import { TicketRef } from "@/components/TicketRef";
import { StatusRule } from "@/components/StatusRule";
import { CountUp } from "@/components/CountUp";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { useAuth } from "@/lib/auth";
import { useComposer } from "@/lib/composer";
import { ApiError, request } from "@/lib/api";
import { absoluteDateTime, metres } from "@/lib/format";
import type { ClusterResult, PublicIssue } from "@/lib/types";

/**
 * Report result (blueprint §3.3).
 *
 * "Give the citizen the artifact they have never had before, and tell them
 * honestly what the clustering engine decided."
 *
 * The screen prefers the ingest response handed over from the composer, and
 * falls back to refetching by reference. That fallback is why
 * GET /public/issues/by-ref/{ref} had to exist: without it this page -- the one
 * screen a person will refresh, share and come back to -- breaks on reload.
 *
 * Blueprint §9: a citizen never sees internal vocabulary. The word "merged"
 * does not appear on this screen, and neither does "cluster". They see "you are
 * the 4th person to report this".
 */
const noChanges = () => () => {};
function readHanded(ref: string): string | null {
  try {
    return window.sessionStorage.getItem(`ct:${ref}`);
  } catch {
    return null;
  }
}

export default function ReportSuccessPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = use(params);
  const { session } = useAuth();
  const { reset } = useComposer();

  // The hand-over from the composer is read as INITIAL state, not assigned by
  // an effect. It is already on the device, so there is no moment at which this
  // screen legitimately knows nothing -- rendering a loading state first and
  // correcting it would be a cascading render and a visible flicker on the one
  // screen the citizen is most likely to be staring at.
  // The server has no such storage, so it renders without it and the browser adds it.
  const handed = useSyncExternalStore(noChanges, () => readHanded(ref), () => null);
  const result = useMemo(() => (handed ? (JSON.parse(handed) as ClusterResult) : null), [handed]);
  const lookup = useQuery({
    ...workflowRefresh,
    queryKey: ["public-complaint-tracking", ref],
    queryFn: ({ signal }) => request<PublicIssue>(`/public/issues/by-ref/${encodeURIComponent(ref)}`, { signal, cache: "no-store" }),
    retry: false,
  });
  const issue = lookup.data;
  const notFound = lookup.error instanceof ApiError && lookup.error.status === 404 && !result && !issue;
  const lookupError = lookup.isError && !notFound ? lookup.error : null;
  const [openedAt] = useState(() => Date.now());
  const cleared = useRef<string | null>(null);

  useEffect(() => {
    if (!issue || cleared.current === ref) return;
    cleared.current = ref;
    // Clear the delivered draft once, never a new draft created during polling.
    reset();
  }, [issue, ref, reset]);

  const retryStatus = () => { void lookup.refetch(); };

  if (lookupError && !result && !issue) return (
    <PageShell>
      <h1 className="text-display">Report status unavailable</h1>
      <ErrorState action="Loading the report status" problem={lookupError instanceof ApiError ? lookupError.problem : undefined} onRetry={retryStatus} />
      <Link href="/dashboard" className="underline">Back to dashboard</Link>
    </PageShell>
  );

  if (notFound) {
    return (
      <PageShell>
        <h1 className="text-display">That ticket number was not found</h1>
        <p className="mt-3 text-body">
          Nothing here has the reference <span className="font-mono">{ref}</span>. It
          may have been typed slightly wrong.
        </p>
        <p className="mt-4">
          <Link href="/issues" className="text-body underline text-ink">
            Look through all complaints
          </Link>
        </p>
      </PageShell>
    );
  }

  if (!result && !issue) {
    return (
      <PageShell>
        <LoadingState label="Loading your ticket" />
      </PageShell>
    );
  }

  // People, not reports: one person may have sent several.
  const count = result?.distinctReporterCount ?? issue?.distinctReporterCount ?? 1;
  // The report landed on work that was already marked fixed (or was, and came back).
  const reopened = result ? result.status === "REOPENED" : issue?.status === "REOPENED";
  const first = count <= 1;
  const deadline = result?.dueAt ?? issue?.effectiveDeadline;
  const late = deadline ? Date.parse(deadline) < openedAt : false;
  const finished = !result && ["RESOLVED", "CLOSED", "REJECTED"].includes(issue?.status ?? "");
  const due = !deadline || finished ? "" : late
    ? `The deadline was ${absoluteDateTime(deadline)}, so it is already late.`
    : `Due by ${absoluteDateTime(deadline)}.`;
  const distance = result?.distanceToClusterM ?? null;

  return (
    <PageShell>
      <h1 className="text-display">{result ? "Report received" : "Report status"}</h1>
      {lookupError && <ErrorState action="Refreshing the report status" problem={lookupError instanceof ApiError ? lookupError.problem : undefined} onRetry={retryStatus} />}
      <p className="mt-4 text-meta text-ink-muted">Ticket number</p>
      <div className="mt-1">
        <TicketRef publicRef={ref} issueId={issue?.id} size="large" copyable />
      </div>

      <section className="mt-8">
        {reopened ? (
          <>
            <p className="text-heading">This problem was reported and fixed before.</p>
            <p className="mt-2 text-body">
              Your report opened it again, so the department has to go back. {due}
            </p>
          </>
        ) : first ? (
          <>
            <p className="text-heading">First report of this problem.</p>
            {due && <p className="mt-2 text-body">{due}</p>}
          </>
        ) : (
          <>
            <p className="flex items-baseline gap-3">
              <CountUp to={count} />
              <span className="text-body">people have reported this problem{result ? ", including you" : ""}.</span>
            </p>
            <p className="mt-2 text-body">
              {distance != null
                ? `Your report was ${metres(distance)} from the others. `
                : ""}
              {due}
            </p>
            <p className="mt-2 text-dense text-ink-muted" style={{ maxWidth: "var(--measure-prose)" }}>
              More people reporting the same problem raises its priority, which
              shortens its deadline.
            </p>
          </>
        )}
      </section>

      {issue && (
        <section className="mt-8">
          <div className="flex flex-wrap items-center gap-4">
            <StatusRule status={issue.status} />
            <span className="text-dense">{issue.categoryName}</span>
          </div>
          <p className="mt-2 text-dense text-ink-muted">
            {issue.wardName}
            {issue.departmentName ? ` · ${issue.departmentName} is responsible` : ""}
          </p>
          <p className="mt-4">
            <Link href={`/issues/${issue.id}`} className="text-body underline text-ink">
              See this complaint
            </Link>
          </p>
        </section>
      )}

      {!session && result && (
        <section className="mt-8 border-t border-rule pt-4" style={{ maxWidth: "var(--measure-prose)" }}>
          <p className="text-body">
            You reported this without an account, so nobody can ask you whether it was fixed. Keep the ticket
            number to follow it.
          </p>
          <p className="mt-2">
            <Link href="/register" className="text-body underline text-ink">
              Create an account for your next report
            </Link>
          </p>
        </section>
      )}
    </PageShell>
  );
}
