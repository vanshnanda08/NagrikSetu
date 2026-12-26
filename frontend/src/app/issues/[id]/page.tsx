"use client";

import { AdministrativeClosureNotice } from "@/components/AdministrativeClosureNotice";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { PageShell } from "@/components/PageShell";
import { StatusRule } from "@/components/StatusRule";
import { TicketRef } from "@/components/TicketRef";
import { PriorityBadge } from "@/components/PriorityBadge";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { MapCanvas } from "@/components/MapCanvas";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { useIssue, useIssueHistory, useIssueReports } from "@/lib/queries";
import { STATUS, isOverdue } from "@/lib/status";
import { absoluteDateTime, ageLabel, reporters } from "@/lib/format";
import type { PublicHistoryEntry } from "@/lib/types";
import { isUnknownTicket, type ApiError } from "@/lib/api";
import { canCloseComplaint } from "@/lib/adminClosure";
import { useAuth } from "@/lib/auth";
import { IssueEngagement } from "@/components/IssueEngagement";
import { EvidencePhoto } from "@/components/EvidencePhoto";
import { ProgressTrack } from "@/components/ProgressTrack";
import { repairWasReopened } from "@/lib/progress";
import { SectionTabs } from "@/components/SectionTabs";
import { useSignIn } from "@/lib/signInDialog";
import { ticketWorkReturn } from "@/lib/navigation";

/**
 * Issue detail (blueprint §3.6): everything publicly known about one work item.
 *
 * The timeline shows the actor's ROLE and never a name, because reporter and
 * staff identity is not public. The server enforces that -- `PublicHistoryDto`
 * has no name and no id to render -- so this screen could not leak one if it
 * tried, which is the right place for that guarantee to live.
 */
export default function IssueDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const { id } = use(params);
  const backToWork = ticketWorkReturn(use(searchParams).returnTo);
  const issue = useIssue(id);
  const reports = useIssueReports(id);
  const history = useIssueHistory(id);
  const { session } = useAuth();
  const { openSignIn } = useSignIn();
  const [activity, setActivity] = useState("history");
  const loaded = !issue.isPending;
  // A notification about a question links to #updates, so the question is open on arrival.
  useEffect(() => {
    const follow = () => {
      if (window.location.hash !== "#updates") return;
      setActivity("updates");
      requestAnimationFrame(() => document.getElementById("issue-activity-tab-updates")?.scrollIntoView({ block: "center" }));
    };
    const first = window.setTimeout(follow);
    window.addEventListener("hashchange", follow);
    return () => { window.clearTimeout(first); window.removeEventListener("hashchange", follow); };
  }, [loaded]);
  const canModerate = session?.role === "SUPERVISOR" || session?.role === "ADMIN";

  if (issue.isPending) {
    return (
      <PageShell wide>
        <BackToWork href={backToWork} />
        <LoadingState label="Loading issue" />
      </PageShell>
    );
  }

  if (issue.isError && (!issue.data || [401, 403, 404].includes((issue.error as ApiError).status))) {
    const err = issue.error as ApiError;
    // A missing ticket renders the not-found screen with a way onward, never
    // a redirect (blueprint §3.6). A redirect would destroy the URL somebody
    // was sent. "Missing" includes an id the server could not parse -- a
    // pasted ticket reference -- which is a wrong URL, not a dead connection.
    return (
      <PageShell>
        <BackToWork href={backToWork} />
        {isUnknownTicket(err) ? (
          <>
            <h1 className="text-display">No such ticket</h1>
            <p className="mt-3 text-body">
              Nothing here has that reference. It may have been typed slightly wrong.
            </p>
            <p className="mt-4">
              <Link href="/issues" className="text-body underline text-ink">
                Search the issue index
              </Link>
            </p>
          </>
        ) : (
          <ErrorState action="Loading this issue" problem={err?.problem} onRetry={() => void issue.refetch()} />
        )}
      </PageShell>
    );
  }

  const i = issue.data!;
  const paused = i.status === "PENDING_VERIFICATION";
  const [firstReport, ...otherReports] = reports.data ?? [];
  const ended = i.status === "CLOSED" || i.status === "REJECTED";
  // Beside the photo while there is no repair photo, below the pair once there is one.
  const reported = reports.data && reports.data.length > 0 && <section className="issue-report-details" aria-labelledby="report-details-heading">
      <h3 id="report-details-heading" className="text-dense font-semibold">What people reported</h3>
      <ol className="list-none m-0 p-0">{reports.data.map(report => <li key={report.id} className="issue-report-note">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-meta font-semibold">Report {report.sequence}</h4><time className="text-meta text-ink-muted" dateTime={report.createdAt}>{absoluteDateTime(report.createdAt)}</time></div>
        <p className="text-dense whitespace-pre-wrap">{report.description?.trim() || "No description was given."}</p>
        {report.landmark && <p className="text-meta text-ink-muted">Near {report.landmark}</p>}
      </li>)}</ol>
    </section>;
  // Newest first, so the latest step is the one on screen.
  const steps = [...(history.data ?? [])].reverse();

  const mapQuery = new URLSearchParams({ view: "map", status: i.status, c: `${i.lat - .002},${i.lng - .002},${i.lat + .002},${i.lng + .002}`, z: "17" });
  return (
    <PageShell wide className="open-page complaint-page">
      {issue.isError && <ErrorState action="Refreshing this complaint" problem={(issue.error as ApiError)?.problem} onRetry={() => void issue.refetch()} />}
      <header className="issue-summary">
        <BackToWork href={backToWork} />
        <TicketRef publicRef={i.publicRef} copyable />
        <h1 className="text-display">{i.categoryName}</h1>
        <p className="text-dense text-ink-muted">{i.wardName}{i.departmentName ? ` · ${i.departmentName}` : ""} · {ageLabel(i.firstReportedAt)}</p>
        <div className="issue-reference-row">
          <StatusRule status={i.status} />
          <PriorityBadge priority={i.priority} score={i.priorityScore} />
          <DeadlineCountdown status={i.status} effectiveDeadline={i.effectiveDeadline} resolvedAt={i.resolvedAt} />
        </div>
        {i.mergedIntoId && <p role="status" className="issue-merge-notice text-dense">This complaint was joined with <Link href={`/issues/${i.mergedIntoId}`} className="underline">{i.mergedIntoRef}</Link>. Its reports now count there; follow that ticket for progress.</p>}
        <AdministrativeClosureNotice status={i.status} resolvedAt={i.resolvedAt} />
      </header>
      <ProgressTrack issue={i} history={history} />

      <div className="issue-overview-grid">
        <section className="issue-panel issue-evidence" aria-labelledby="evidence-heading">
          <h2 id="evidence-heading" className="text-heading">Photos and repair</h2>
          {reports.isPending && <LoadingState label="Loading report photos" />}
          {reports.isError && <ErrorState action="Loading report photos" problem={(reports.error as ApiError)?.problem} onRetry={() => void reports.refetch()} />}
          {reports.data?.length === 0 && !i.resolutionPhotoUrl && <p className="mt-2 text-dense text-ink-muted">{i.mergedIntoId ? "The photos moved with the reports to the joined complaint." : "No report photos available."}</p>}
          <div className="issue-photo-pair">
            {firstReport && <EvidencePhoto src={firstReport.photoUrl} title={i.resolutionPhotoUrl ? "Before" : undefined} label={reportLabel(firstReport)} />}
            {i.resolutionPhotoUrl
              ? <EvidencePhoto src={i.resolutionPhotoUrl} title="After" label={history.data && repairWasReopened(history.data) ? "Repair photo from before it was reopened" : "Repair photo from the department"} />
              : firstReport && <div className="issue-photo-beside">{reported}
                <p className="issue-photo-empty text-dense text-ink-muted">{ended ? "The department did not send a repair photo." : "The department has not sent a repair photo yet."}</p>
              </div>}
          </div>
          {otherReports.length > 0 && <>
            <h3 className="issue-photo-more text-dense font-semibold">Other reports of the same problem</h3>
            <div className="issue-photo-strip" role="group" tabIndex={0} aria-label="Photos from the other reports">
              {otherReports.map(r => <EvidencePhoto key={r.id} src={r.photoUrl} label={reportLabel(r)} />)}
            </div>
          </>}
          {i.resolutionPhotoUrl && <div className="issue-fix">
            <h3 className="text-dense font-semibold">Repair</h3>
            <p className="text-dense">{i.resolutionNote || "The department sent a repair photo without a note."}</p>
            {i.resolvedAt && i.resolvedWithoutVerification && <p className="issue-verification-notice text-dense">Resolved without citizen confirmation. The <Link href="/dashboard" className="underline">dashboard</Link> shows how often this happens.</p>}
          </div>}
          {i.resolutionPhotoUrl && reported}
        </section>

        <section className="issue-panel issue-activity" aria-label="Complaint activity">
          <SectionTabs label="Complaint activity" prefix="issue-activity" items={[{ id: "history", label: "History" }, { id: "updates", label: "Updates and questions" }]} current={activity} onChange={setActivity} />
          <div id="issue-activity-panel-history" role="tabpanel" aria-labelledby="issue-activity-tab-history" hidden={activity !== "history"} tabIndex={0}>
            <h2 className="text-heading">What has happened</h2>
            {history.isPending && <LoadingState label="Loading the history" />}
            {history.isError && <ErrorState action="Loading the history" problem={(history.error as ApiError)?.problem} onRetry={() => void history.refetch()} />}
            {history.data?.length === 0 && <p className="mt-2 text-dense text-ink-muted">{i.status === "NEW" ? "Reported. The department has not looked at it yet." : "The steps of this complaint were not recorded."}</p>}
            <ol className="issue-timeline list-none p-0">{steps.slice(0, RECENT_STEPS).map(step => <HistoryStep key={step.createdAt + step.toStatus} step={step} />)}</ol>
            {steps.length > RECENT_STEPS && <details><summary className="text-dense">Earlier steps ({steps.length - RECENT_STEPS})</summary>
              <ol className="issue-timeline list-none p-0">{steps.slice(RECENT_STEPS).map(step => <HistoryStep key={step.createdAt + step.toStatus} step={step} />)}</ol>
            </details>}
          </div>
          <div id="issue-activity-panel-updates" role="tabpanel" aria-labelledby="issue-activity-tab-updates" hidden={activity !== "updates"} tabIndex={0}>
            {session ? <IssueEngagement issueId={i.id} /> : <div><h2 className="text-heading">Updates and questions</h2><p className="mt-2 mb-3 text-dense text-ink-muted">Sign in to follow this complaint or answer questions from the department.</p><Button onClick={() => openSignIn()}>Sign in</Button></div>}
          </div>
        </section>

        <section className="issue-panel issue-location" aria-labelledby="location-heading">
          <h2 id="location-heading" className="text-heading">Details</h2>
          <div className="issue-location-map"><MapCanvas center={{ lat: i.lat, lng: i.lng }} zoom={17} height={220} markers={[{ id: i.id, lat: i.lat, lng: i.lng, kind: "centroid", color: STATUS[i.status].color, overdue: isOverdue(i.status, i.effectiveDeadline), label: i.publicRef }]} /></div>
          <Link href={`/issues?${mapQuery}`} className="inline-flex items-center min-h-11 text-dense underline">Open larger map</Link>
          <dl className="issue-facts mt-2">
            <Fact label="Reported by">{reporters(i.distinctReporterCount)}, {i.reportCount} report{i.reportCount === 1 ? "" : "s"}</Fact>
            <Fact label="Deadline">{paused ? "Paused while reporters check the repair" : absoluteDateTime(i.effectiveDeadline)}</Fact>
            {i.escalationLevel > 0 && <Fact label="Escalated">Level {i.escalationLevel} of 4</Fact>}
            {i.reopenCount > 0 && <Fact label="Reopened">{i.reopenCount} time{i.reopenCount === 1 ? "" : "s"}</Fact>}
          </dl>
          <div className="issue-context-links">
            <Link href={`/issues/${i.id}/cluster`} className="text-dense underline">How these reports were grouped</Link>
            {canCloseComplaint(session?.role, i.status) && <Link href={`/work?view=assignments&tab=${i.status === "RESOLVED" ? "ready_to_close" : "all"}&issue=${i.id}`} className="text-dense underline">Close complaint</Link>}
            {canModerate && !i.mergedIntoId && <details><summary className="text-dense">Staff tools</summary><Link href={`/supervisor/issues/${i.id}/cluster`} className="text-dense underline">Split or merge</Link><Link href={`/supervisor/issues/${i.id}`} className="text-dense underline">Moderate</Link></details>}
          </div>
        </section>
      </div>
    </PageShell>
  );
}

/** The newest steps stay on screen; the rest open on request. */
const RECENT_STEPS = 3;

function reportLabel(r: { sequence: number; landmark: string | null }) {
  return `Report ${r.sequence}${r.landmark ? `, near ${r.landmark}` : ""}`;
}

function HistoryStep({ step }: { step: PublicHistoryEntry }) {
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><StatusRule status={step.toStatus} /><span className="text-meta text-ink-muted">by {step.actorRole.toLowerCase()}</span></div>
      <time className="text-meta text-ink-muted" dateTime={step.createdAt}>{absoluteDateTime(step.createdAt)}</time>
      {step.note && <p className="text-dense">{step.note}</p>}
    </li>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="issue-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function BackToWork({ href }: { href: string | null }) {
  return href ? <Link href={href} className="ticket-back-link text-dense underline">← Back to complaints</Link> : null;
}
