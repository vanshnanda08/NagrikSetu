"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/lib/auth";
import { request, type ApiError } from "@/lib/api";
import { ageLabel, humaniseMs } from "@/lib/format";
import { keys } from "@/lib/queries";
import type { AwaitingVerdict, MyReportsPage } from "@/lib/types";
import { useNow } from "@/lib/useNow";
import { workflowRefresh } from "@/lib/workflowRefresh";
import { ComplaintLine } from "./ComplaintLines";

const WAITING_SHOWN = 2;
const REPORTS_SHOWN = 3;

/** What a signed-in citizen came for: repairs only they can confirm, then their own reports. */
export function MyReports() {
  const { session, authed } = useAuth();
  const waiting = useQuery({
    ...workflowRefresh,
    queryKey: keys.myVerifications(session?.userId),
    queryFn: () => authed(token => request<AwaitingVerdict[]>("/me/verifications", { token })),
    enabled: Boolean(session),
  });
  const reports = useQuery({
    ...workflowRefresh,
    queryKey: ["me", "reports", session?.userId, "recent"],
    queryFn: () => authed(token => request<MyReportsPage>(`/me/reports?limit=${REPORTS_SHOWN}`, { token })),
    enabled: Boolean(session),
  });
  const total = waiting.data?.length ?? 0;

  return (
    <section className="my-reports surface-card" aria-label="Your reports and repairs">
      {waiting.isError && <ErrorState action="Loading repairs waiting for you" problem={(waiting.error as ApiError)?.problem} onRetry={() => void waiting.refetch()} />}
      {total > 0 && (
        <section aria-labelledby="waiting-heading">
          <div className="my-reports-heading">
            <h2 id="waiting-heading" className="text-dense font-semibold">Repairs waiting for you to confirm</h2>
            {total > WAITING_SHOWN && <Link href="/me/reports">See all {total}</Link>}
          </div>
          <ol className="complaint-lines">
            {waiting.data!.slice(0, WAITING_SHOWN).map(({ issue, silenceDeadline }) => (
              <ComplaintLine key={issue.id} href={`/me/verify/${issue.id}`} category={`Check the repair: ${issue.categoryName}`} place={issue.wardName} status={issue.status}
                details={silenceDeadline && <TimeToAnswer until={silenceDeadline} />} />
            ))}
          </ol>
        </section>
      )}
      <section aria-labelledby="recent-reports-heading">
        <div className="my-reports-heading">
          <h2 id="recent-reports-heading" className="text-dense font-semibold">Your recent reports</h2>
          {Boolean(reports.data?.total) && <Link href="/me/reports">See all {reports.data!.total}</Link>}
        </div>
        {reports.isPending && <LoadingState label="Loading your reports" />}
        {reports.isError && <ErrorState action="Loading your reports" problem={(reports.error as ApiError)?.problem} onRetry={() => void reports.refetch()} />}
        {reports.data?.total === 0 && <div className="my-reports-empty">
          <p className="text-dense text-ink-muted">You have not reported anything yet. When you do, you can follow it here and confirm the repair.</p>
          <Link href="/report" className="ui-button" data-variant="secondary">Report your first problem</Link>
        </div>}
        {Boolean(reports.data?.items.length) && <ol className="complaint-lines">
          {reports.data!.items.map(report => (
            <ComplaintLine key={report.reportId} href={`/issues/${report.issue.id}`} category={report.issue.categoryName} place={report.issue.wardName} status={report.issue.status}
              details={<span>{ageLabel(report.reportedAt)}</span>} />
          ))}
        </ol>}
      </section>
    </section>
  );
}

/** Silence counts as agreement, so the reader needs to know how long they have. */
function TimeToAnswer({ until }: { until: string }) {
  const now = useNow();
  const left = Date.parse(until) - now;
  return now === 0 || left <= 0 ? null : <span>{humaniseMs(left)} left to answer</span>;
}
