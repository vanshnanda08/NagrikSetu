"use client";

import { isMovable } from "@/lib/moderation";
import { workflowRefresh } from "@/lib/workflowRefresh";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { WorkIssuePanel } from "@/components/work/WorkIssuePanel";
import { workHref } from "@/lib/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { ComplaintsShell } from "@/components/work/ComplaintsShell";

import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { StatusRule } from "@/components/StatusRule";
import { ClusterThumbnail } from "@/components/ClusterThumbnail";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { ageLabel, metres, reporters } from "@/lib/format";
import { invalidateAfterModeration, reviewCause } from "@/lib/moderation";
import { useSignIn } from "@/lib/signInDialog";
import type { ModerationResult, ReviewItem, ReviewPage } from "@/lib/types";

const PAGE = 25;

/**
 * Review queue (blueprint 3.17): every issue the clustering engine flagged for
 * a person, from all three causes, each labelled with its cause in words.
 *
 * Each row can be confirmed, or split and merged. Opening the row shows the work
 * and the moderation tools (category, ward, rejection, privacy). Scoped server-side to the caller's department or ward.
 */
export default function ReviewQueuePage() {
  const params = useSearchParams();
  const selectedIssue = params.get("issue");
  const { session, initialising, authed } = useAuth();
  const { openSignIn } = useSignIn();
  const router = useRouter();
  const requestedOffset = Number(params.get("reviewOffset"));
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset > 0 ? requestedOffset : 0;
  const isSupervisor = session?.role === "SUPERVISOR" || session?.role === "ADMIN";

  const page = useQuery({
    ...workflowRefresh,
    queryKey: ["supervisor", "review", session?.userId, offset],
    queryFn: () => authed((token) => request<ReviewPage>(`/supervisor/review?limit=${PAGE}&offset=${offset}`, { token })),
    enabled: Boolean(isSupervisor),
    staleTime: 30_000,
  });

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
        <h1 className="text-display">Review queue</h1>
        <EmptyState
          message={
            session
              ? "The review queue is for supervisors and administrators."
              : "Sign in with a supervisor account to see issues waiting for review."
          }
          {...(session ? {} : { actionLabel: "Sign in", onAction: openSignIn })}
        />
      </PageShell>
    );
  }

  return (
    <ComplaintsShell view="review">
      <h2 className="sr-only">Review queue</h2>
      <p className="mt-3 text-dense text-ink-muted">Reports the system was not sure how to group. Check whether each one is a single problem.</p>

      {page.isPending && <LoadingState label="Loading the review queue" />}
      {page.isError && (
        <ErrorState
          action="Loading the review queue"
          problem={(page.error as ApiError)?.problem}
          onRetry={() => void page.refetch()}
        />
      )}

      {page.data && page.data.items.length === 0 && <EmptyState message={offset ? "No groupings on this page." : "Nothing needs review."} {...(offset ? { actionLabel: "Back to first page", actionHref: workHref(params.toString(), { reviewOffset: null, issue: null }) } : {})} />}
      {page.data && page.data.items.length === 0 && selectedIssue && <div className="work-master-detail detail-only has-selection"><WorkIssuePanel issueId={selectedIssue} closeHref={workHref(params.toString(), { issue: null })} /></div>}

      {page.data && page.data.items.length > 0 && (
          <div className={`work-master-detail${selectedIssue ? " has-selection" : ""}`}>
          <div className="work-queue" role="region" aria-label="Grouping review queue">
          <p className="work-queue-heading">{offset + 1}–{offset + page.data.items.length} of {page.data.total}, oldest first</p>
          <ol className="work-list" tabIndex={0}>
            {page.data.items.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </ol>
          </div>
          {selectedIssue ? <WorkIssuePanel issueId={selectedIssue} closeHref={workHref(params.toString(), { issue: null })} /> : <div className="work-empty-detail"><h2 className="text-heading">Review a grouping</h2><p className="text-dense text-ink-muted mt-2">Select one to see the complaint and its work.</p></div>}
          </div>
      )}
      {page.data && (offset > 0 || offset + page.data.items.length < page.data.total) && (
        <nav className="work-queue-pagination" aria-label="Review queue pages">
          <Button variant="secondary" disabled={offset === 0 || page.isFetching} onClick={() => router.push(workHref(params.toString(), { reviewOffset: offset > PAGE ? String(offset - PAGE) : null, issue: null }), { scroll: false })}>Previous</Button>
          <Button variant="secondary" disabled={offset + page.data.items.length >= page.data.total || page.isFetching} onClick={() => router.push(workHref(params.toString(), { reviewOffset: String(offset + PAGE), issue: null }), { scroll: false })}>Next</Button>
        </nav>
      )}
    </ComplaintsShell>
  );
}

function Row({ item }: { item: ReviewItem }) {
  const params = useSearchParams();
  const { authed } = useAuth();
  const qc = useQueryClient();
  const cause = reviewCause(item.reviewReason);
  const selected = params.get("issue") === item.id;

  const act = useMutation({
    mutationFn: (a: { path: string; body: unknown }) =>
      authed((token) => request<ModerationResult | unknown>(a.path, { method: "POST", token, body: a.body })),
    onSuccess: () => invalidateAfterModeration(qc),
  });

  return (
    <li className="work-row flex-wrap" data-selected={selected}>
      <ClusterThumbnail lat={item.lat} lng={item.lng} points={item.points} capM={item.extentCapM} />
      <div className="work-row-body" style={{ flexBasis: "15rem" }}>
        <div className="work-row-top">
          <StatusRule status={item.status} audience="staff" />
          <span className="text-meta text-ink-muted">{ageLabel(item.firstReportedAt)}</span>
        </div>
        <Link href={workHref(params.toString(), { view: "review", issue: item.id })} scroll={false} className="work-queue-item" aria-current={selected ? "true" : undefined}>
          {item.categoryName}<span className="sr-only">, {item.publicRef}</span>
        </Link>
        <p className="text-dense">{item.wardName}</p>
        <p className="text-dense mt-1"><strong className="font-semibold">{cause.title}.</strong> {cause.explain}</p>
        <div className="work-row-details">
          <span className="font-mono">{item.publicRef}</span>
          <span>{reporters(item.distinctReporterCount)}, {item.reportCount} report{item.reportCount === 1 ? "" : "s"}</span>
          <span>{metres(item.extentM)} across, limit {metres(item.extentCapM)}</span>
        </div>
        <div className="work-row-actions">
          <Button
            variant="secondary"
            disabled={act.isPending}
            onClick={() => act.mutate({ path: `/supervisor/issues/${item.id}/confirm`, body: {} })}
          >
            Confirm grouping
          </Button>
          {isMovable(item.status) && <Link href={`/supervisor/issues/${item.id}/cluster`} className="ui-button" data-variant="secondary">Split or merge</Link>}
        </div>
        {act.isError && <ErrorState action="That action" problem={(act.error as ApiError)?.problem} />}
      </div>
    </li>
  );
}
