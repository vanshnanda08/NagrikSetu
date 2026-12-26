"use client";

import { workflowRefresh } from "@/lib/workflowRefresh";

import Link from "next/link";
import { use, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdministrativeClosureNotice } from "@/components/AdministrativeClosureNotice";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { EvidencePhoto } from "@/components/EvidencePhoto";
import { StatusRule } from "@/components/StatusRule";
import { TextField } from "@/components/TextField";
import { TicketRef } from "@/components/TicketRef";
import { useAuth } from "@/lib/auth";
import { ApiError, isUnknownTicket, request } from "@/lib/api";
import { keys } from "@/lib/queries";
import { absoluteDateTime } from "@/lib/format";
import { statusWord } from "@/lib/status";
import { useSignIn } from "@/lib/signInDialog";
import type { Verdict, VerificationView, VoteResult } from "@/lib/types";

/**
 * Verify a fix (blueprint §3.12): one question, answered in two taps.
 *
 * "Fixed" and "Not fixed" are both `secondary` and both take the same two taps
 * -- choose, then send. Making one of them a single tap would weight it as
 * surely as colouring it would, and the share of fixes citizens accept is the
 * measurement the project rests on.
 *
 * The server decides everything that matters here: whether this caller may
 * vote, what they already said, and what the tally is. The screen renders
 * those answers. In particular `ineligibleReason` is shown verbatim, and a
 * second vote is not prevented by hiding the controls alone -- the endpoint
 * refuses it with 409 and the recorded verdict, and this page then shows that
 * verdict rather than an error (blueprint §3.12).
 */
export default function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { session, initialising, authed } = useAuth();
  const { openSignIn } = useSignIn();
  const qc = useQueryClient();

  const [draft, setDraft] = useState<{ key: string; choice: Verdict; reason: string } | null>(null);
  const [submitted, setSubmitted] = useState<{ key: string; result: VoteResult } | null>(null);

  const view = useQuery({
    ...workflowRefresh,
    queryKey: keys.myVerification(session?.userId, id),
    queryFn: () => authed((token) => request<VerificationView>(`/me/verifications/${id}`, { token })),
    enabled: Boolean(session),
    // The tally moves when other reporters vote. Opening the page is the
    // moment somebody wants it current.
    staleTime: 0,
  });

  // A refreshed repair round needs a new answer. Keep a draft through polls of
  // the same round, but never reuse its choice or result for a later repair.
  const roundKey = `${session?.userId}:${id}:${view.data?.round}`;
  const choice = draft?.key === roundKey ? draft.choice : null;
  const reason = draft?.key === roundKey ? draft.reason : "";
  const result = submitted?.key === roundKey ? submitted.result : null;

  const vote = useMutation({
    mutationFn: ({ key, ...body }: { key: string; verdict: Verdict; reason?: string }) => {
      void key;
      return authed((token) =>
        request<VoteResult>(`/issues/${id}/verify`, { method: "POST", token, body }),
      );
    },
    onSuccess: (result, variables) => setSubmitted({ key: variables.key, result }),
    onSettled: () => {
      // DD-057: a vote can change the issue's status, so it invalidates every
      // view that status appears in -- not only this one. That includes the
      // 409 paths: "already answered" and "voting closed" both mean this
      // screen's copy of the issue was out of date.
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["issue", id] });
      void qc.invalidateQueries({ queryKey: ["issues"] });
      void qc.invalidateQueries({ queryKey: ["bbox"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  if (initialising) {
    return (
      <PageShell>
        <LoadingState label="Checking your session" />
      </PageShell>
    );
  }

  if (!session) {
    return (
      <PageShell>
        <h1 className="text-display">Is it fixed?</h1>
        <EmptyState
          message="Sign in with the account you reported this from to say whether it is fixed."
          actionLabel="Sign in"
          onAction={openSignIn}
        />
      </PageShell>
    );
  }

  if (view.isPending) {
    return (
      <PageShell wide>
        <LoadingState label="Loading the fix" />
      </PageShell>
    );
  }

  if (view.isError && (!view.data || [401, 403, 404].includes((view.error as ApiError).status))) {
    const err = view.error as ApiError;
    return (
      <PageShell>
        {isUnknownTicket(err) ? (
          <>
            <h1 className="text-display">No such ticket</h1>
            <p className="mt-3 text-body">
              Nothing here has that reference. The link may have been copied incompletely.
            </p>
            <p className="mt-4">
              <Link href="/me/notifications" className="text-body underline text-ink">
                Your notifications
              </Link>
            </p>
          </>
        ) : (
          <ErrorState action="Loading this fix" problem={err?.problem} onRetry={() => void view.refetch()} />
        )}
      </PageShell>
    );
  }

  const v = view.data!;
  const i = v.issue;
  const pending = i.status === "PENDING_VERIFICATION";
  // A 409 already-verified carries the recorded verdict, so the screen can
  // show it even before the refetch lands.
  const conflictVerdict =
    vote.variables?.key === roundKey && vote.error instanceof ApiError && vote.error.status === 409
      ? ((vote.error.problem?.verdict as Verdict | undefined) ?? null)
      : null;
  const recorded = result?.verdict ?? v.myVerdict ?? conflictVerdict;
  const canVote = v.eligible && pending && !recorded;

  const submit = () => {
    if (!choice) return;
    const trimmed = reason.trim();
    vote.mutate({ key: roundKey, verdict: choice, ...(choice === "NOT_FIXED" && trimmed ? { reason: trimmed } : {}) });
  };

  return (
    <PageShell wide>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <TicketRef publicRef={i.publicRef} issueId={i.id} />
        <StatusRule status={result?.status ?? i.status} />
      </div>

      <AdministrativeClosureNotice status={i.status} resolvedAt={i.resolvedAt} />
      <h1 className="mt-3 text-display">Is it fixed?</h1>
      {view.isError && <ErrorState action="Refreshing this complaint" problem={(view.error as ApiError)?.problem} onRetry={() => void view.refetch()} />}
      <p className="mt-1 text-body text-ink-muted">
        {i.categoryName} · {i.wardName}
        {i.departmentName ? ` · ${i.departmentName}` : ""}
      </p>

      <div className="workspace-scroll verification-workspace" tabIndex={0} role="region" aria-label="Photos and citizen verification">
      {/* Before and after: side by side from md, stacked below, both full width. */}
      <div className="verification-photos">
        <EvidencePhoto src={v.beforePhotoUrl} title="Before" label="As it was reported" />
        <EvidencePhoto src={i.resolutionPhotoUrl} title="After" label={`The department’s photo${v.submittedAt ? `, sent ${absoluteDateTime(v.submittedAt)}` : ""}`} />
      </div>

      {i.resolutionNote && (
        <section className="verification-note" style={{ maxWidth: "var(--measure-prose)" }}>
          <h2 className="text-heading">What the department says it did</h2>
          <p className="mt-2 text-body">{i.resolutionNote}</p>
        </section>
      )}

      <section className="verification-answer" style={{ maxWidth: "var(--measure-prose)" }}>
        {!v.eligible && <p className="text-body">{v.ineligibleReason}</p>}

        {v.eligible && recorded && (
          <Recorded verdict={recorded} reason={result ? reason.trim() || null : v.myReason} result={result} />
        )}

        {v.eligible && !recorded && !pending && (
          <p className="text-body">
            This fix is no longer waiting for an answer. The issue is now{" "}
            {statusWord(i.status).toLowerCase()}.
          </p>
        )}

        {canVote && (
          <>
            <h2 className="text-heading">You reported this. Is the problem gone?</h2>
            <div className="mt-4 grid grid-cols-2 gap-3" role="group" aria-label="Your answer">
              <Button
                variant="secondary"
                aria-pressed={choice === "FIXED"}
                onClick={() => setDraft({ key: roundKey, choice: "FIXED", reason })}
                className={choice === "FIXED" ? SELECTED : ""}
              >
                Fixed
              </Button>
              <Button
                variant="secondary"
                aria-pressed={choice === "NOT_FIXED"}
                onClick={() => setDraft({ key: roundKey, choice: "NOT_FIXED", reason })}
                className={choice === "NOT_FIXED" ? SELECTED : ""}
              >
                Not fixed
              </Button>
            </div>

            {choice === "NOT_FIXED" && (
              <div className="mt-4">
                <TextField
                  label="What is still wrong? (optional)"
                  hint="One line. The department sees it."
                  value={reason}
                  maxLength={280}
                  onChange={(e) => setDraft({ key: roundKey, choice: "NOT_FIXED", reason: e.target.value })}
                />
              </div>
            )}

            {choice && (
              <div className="mt-4">
                <Button onClick={submit} disabled={vote.isPending}>
                  {vote.isPending ? "Sending" : choice === "FIXED" ? "Send: fixed" : "Send: not fixed"}
                </Button>
              </div>
            )}

            {vote.isError && vote.variables?.key === roundKey && !conflictVerdict && (
              <ErrorState action="Sending your answer" problem={(vote.error as ApiError)?.problem} />
            )}
          </>
        )}

        {pending && <Tally view={v} result={result} />}
      </section>
      </div>
    </PageShell>
  );
}

/**
 * The chosen answer. A ring rather than a style prop or a border utility:
 * Button sets its own inline style (the 48px hit minimum), which a style prop
 * would replace, and its own border, whose width a second border utility would
 * fight in stylesheet order. Same ring on both answers, so neither is favoured.
 */
const SELECTED = "font-semibold ring-2 ring-ink ring-offset-2 ring-offset-surface";

function verdictWord(verdict: Verdict) {
  return verdict === "FIXED" ? "fixed" : "not fixed";
}

/** What this citizen said, and -- straight after voting -- what it did. */
function Recorded({
  verdict,
  reason,
  result,
}: {
  verdict: Verdict;
  reason: string | null;
  result: VoteResult | null;
}) {
  return (
    <>
      <p className="text-body">
        You said this is <strong>{verdictWord(verdict)}</strong>.
        {reason ? ` Your reason: “${reason}”.` : ""}
      </p>
      {result?.outcome === "REOPENED" && (
        <p className="mt-2 text-body">
          Your answer reopened the issue. The department has been told the fix did not hold.
        </p>
      )}
      {result?.outcome === "RESOLVED" && (
        <p className="mt-2 text-body">
          Your answer completed the confirmation. The issue is now resolved.
        </p>
      )}
      {result?.outcome === "STILL_OPEN" && (
        <p className="mt-2 text-body">
          Recorded. The issue stays open for the others who reported it.
        </p>
      )}
    </>
  );
}

/** Distinguish citizen confirmation, timeout resolution and later closure. */
function Tally({ view, result }: { view: VerificationView; result: VoteResult | null }) {
  // The vote response is newer than the view until the refetch lands.
  const confirmations = result?.confirmations ?? view.confirmations;
  const rejections = result?.rejections ?? view.rejections;
  const required = result?.required ?? view.required;
  const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

  return (
    <div className="mt-6 text-dense text-ink-muted">
      <p>
        So far {people(confirmations)} said fixed and {people(rejections)} said not fixed.
        {view.silenceDeadline && <> Answers count until {absoluteDateTime(view.silenceDeadline)}.</>}
      </p>
      <details className="mt-2">
        <summary className="underline cursor-pointer">How this is decided</summary>
        <ul className="mt-2 pl-5 flex flex-col gap-2 list-disc" style={{ maxWidth: "var(--measure-prose)" }}>
          <li>{required} “fixed” answer{required === 1 ? "" : "s"} {required === 1 ? "marks" : "mark"} it resolved.</li>
          <li>If as many people or more say “not fixed”, it is opened again and the department has to go back.</li>
          <li>If nobody answers in time, it is marked resolved, and the record says that no citizen confirmed it.</li>
          <li>With fewer answers than needed, most answers decide at the deadline.</li>
          <li>A resolved complaint stays open to new reports for a while before it is closed.</li>
        </ul>
      </details>
    </div>
  );
}
