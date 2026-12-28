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
import type { PublicHistoryEntry, PublicIssue, PublicReport } from "@/lib/types";
import { isUnknownTicket, type ApiError, request } from "@/lib/api";
import { canCloseComplaint } from "@/lib/adminClosure";
import { useAuth } from "@/lib/auth";
import { IssueEngagement } from "@/components/IssueEngagement";
import { EvidencePhoto } from "@/components/EvidencePhoto";
import { ProgressTrack } from "@/components/ProgressTrack";
import { repairWasReopened } from "@/lib/progress";
import { SectionTabs } from "@/components/SectionTabs";
import { useSignIn } from "@/lib/signInDialog";
import { ticketWorkReturn } from "@/lib/navigation";
import { useCanAct } from "@/lib/canAct";
import { isTicketAddress, nearPlace } from "@/lib/publicText";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

/**
 * Issue detail (blueprint §3.6): everything publicly known about one work item.
 *
 * The timeline shows the actor's ROLE and never a name, because reporter and
 * staff identity is not public. The server enforces that -- `PublicHistoryDto`
 * has no name and no id to render -- so this screen could not leak one if it
 * tried, which is the right place for that guarantee to live.
 */
type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string | string[] }> };

export default function IssuePage(props: PageProps) {
  const { id } = use(props.params);
  return isTicketAddress(id) ? <ByTicketNumber reference={id.toUpperCase()} /> : <IssueDetailPage {...props} />;
}

/** Looks the number up and moves to the complaint's own address. */
function ByTicketNumber({ reference }: { reference: string }) {
  const router = useRouter();
  const found = useQuery({
    queryKey: ["public-complaint-tracking", reference],
    queryFn: ({ signal }) => request<PublicIssue>(`/public/issues/by-ref/${reference}`, { signal }),
    retry: false,
  });
  const id = found.data?.id;
  useEffect(() => { if (id) router.replace(`/issues/${id}`); }, [id, router]);
  const error = found.error as ApiError | null;
  return (
    <PageShell>
      {error?.status === 404 ? (
        <>
          <h1 className="text-display">No such ticket</h1>
          <p className="mt-3 text-body">No complaint has the number {reference}. It may have been typed slightly wrong.</p>
          <p className="mt-4"><Link href="/issues" className="text-body underline text-ink">Search the issue index</Link></p>
        </>
      ) : error ? (
        <ErrorState action="Looking up this ticket" problem={error.problem} onRetry={() => void found.refetch()} />
      ) : (
        <LoadingState label="Loading issue" />
      )}
    </PageShell>
  );
}

function IssueDetailPage({ params, searchParams }: PageProps) {
  const { id } = use(params);
  const backToWork = ticketWorkReturn(use(searchParams).returnTo);
  const issue = useIssue(id);
  const reports = useIssueReports(id);
  const history = useIssueHistory(id);
  const { session } = useAuth();
  const { openSignIn } = useSignIn();
  const [activity, setActivity] = useState("history");
  const [evidence, setEvidence] = useState("photos");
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
  const moderator = session?.role === "SUPERVISOR" || session?.role === "ADMIN";
  const canModerate = useCanAct(id, moderator) === true;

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
  const allReports = reports.data ?? [];
  const firstReport = allReports[0];
  // With a single report and no repair photo, its words are already beside its photo.
  const listsReports = allReports.length > 1 || (allReports.length === 1 && Boolean(i.resolutionPhotoUrl));
  const ended = ["RESOLVED", "CLOSED", "REJECTED"].includes(i.status);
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
        <section className="issue-panel issue-evidence" aria-label="Photos and reports">
          <SectionTabs label="Photos and reports" prefix="issue-evidence" current={listsReports ? evidence : "photos"} onChange={setEvidence}
            items={[{ id: "photos", label: "Photos and repair" }, ...(listsReports ? [{ id: "reports", label: allReports.length === 1 ? "The report" : `All ${allReports.length} reports` }] : [])]} />
          <div className="issue-panel-body issue-photos" id="issue-evidence-panel-photos" role="tabpanel" aria-labelledby="issue-evidence-tab-photos" hidden={listsReports && evidence !== "photos"} tabIndex={0}>
            {reports.isPending && <LoadingState label="Loading report photos" />}
            {reports.isError && <ErrorState action="Loading report photos" problem={(reports.error as ApiError)?.problem} onRetry={() => void reports.refetch()} />}
            {reports.data?.length === 0 && !i.resolutionPhotoUrl && <p className="text-dense text-ink-muted">{i.mergedIntoId ? "The photos moved with the reports to the joined complaint." : "No report photos available."}</p>}
            {(firstReport || i.resolutionPhotoUrl) && <div className="issue-photo-pair">
              {firstReport && <EvidencePhoto src={firstReport.photoUrl} title={i.resolutionPhotoUrl ? "Before" : undefined} label={reportLabel(firstReport)} />}
              {i.resolutionPhotoUrl
                ? <EvidencePhoto src={i.resolutionPhotoUrl} title="After" label={history.data && repairWasReopened(history.data) ? "Repair photo from before it was reopened" : "Repair photo from the department"} />
                : firstReport && <div className="issue-photo-beside">
                  <h2 className="text-dense font-semibold">What was reported</h2>
                  <ReportNote report={firstReport} />
                  <p className="issue-photo-empty text-dense text-ink-muted">{ended ? "The department did not send a repair photo." : "The department has not sent a repair photo yet."}</p>
                </div>}
            </div>}
            {i.resolutionPhotoUrl && <div className="issue-fix">
              <h2 className="text-dense font-semibold">Repair</h2>
              <p className="text-dense">{i.resolutionNote || "The department sent a repair photo without a note."}</p>
              {i.resolvedAt && i.resolvedWithoutVerification && <p className="issue-verification-notice text-dense">Resolved without citizen confirmation. The <Link href="/dashboard" className="underline">dashboard</Link> shows how often this happens.</p>}
            </div>}
          </div>
          {listsReports && <div className="issue-panel-body" id="issue-evidence-panel-reports" role="tabpanel" aria-labelledby="issue-evidence-tab-reports" hidden={evidence !== "reports"} tabIndex={0}>
            <h2 className="sr-only">What people reported</h2>
            <ol className="issue-report-list list-none m-0 p-0">{allReports.map(report => <li key={report.id}>
              <EvidencePhoto src={report.photoUrl} label={reportLabel(report)} captioned={false} />
              <ReportNote report={report} />
            </li>)}</ol>
          </div>}
        </section>

        <section className="issue-panel issue-activity" aria-label="Complaint activity">
          <SectionTabs label="Complaint activity" prefix="issue-activity" items={[{ id: "history", label: "History" }, { id: "details", label: "Details" }, { id: "updates", label: "Updates and questions" }]} current={activity} onChange={setActivity} />
          <div className="issue-panel-body" id="issue-activity-panel-history" role="tabpanel" aria-labelledby="issue-activity-tab-history" hidden={activity !== "history"} tabIndex={0}>
            <h2 className="sr-only">What has happened</h2>
            {history.isPending && <LoadingState label="Loading the history" />}
            {history.isError && <ErrorState action="Loading the history" problem={(history.error as ApiError)?.problem} onRetry={() => void history.refetch()} />}
            {history.data?.length === 0 && <p className="text-dense text-ink-muted">{i.status === "NEW" ? "Reported. The department has not looked at it yet." : "The steps of this complaint were not recorded."}</p>}
            <ol className="issue-timeline list-none p-0">{steps.slice(0, RECENT_STEPS).map(step => <HistoryStep key={step.createdAt + step.toStatus} step={step} />)}</ol>
            {steps.length > RECENT_STEPS && <details><summary className="text-dense">Earlier steps ({steps.length - RECENT_STEPS})</summary>
              <ol className="issue-timeline list-none p-0">{steps.slice(RECENT_STEPS).map(step => <HistoryStep key={step.createdAt + step.toStatus} step={step} />)}</ol>
            </details>}
          </div>
          {/* Drawn only when open: a map cannot measure itself while hidden. */}
          <div className="issue-panel-body issue-location" id="issue-activity-panel-details" role="tabpanel" aria-labelledby="issue-activity-tab-details" hidden={activity !== "details"} tabIndex={0}>{activity === "details" && <>
          <h2 className="sr-only">Details</h2>
          <div className="issue-location-map"><MapCanvas center={{ lat: i.lat, lng: i.lng }} zoom={17} height={220} markers={[{ id: i.id, lat: i.lat, lng: i.lng, kind: "centroid", color: STATUS[i.status].color, overdue: isOverdue(i.status, i.effectiveDeadline), label: i.publicRef }]} /></div>
          <dl className="issue-facts">
            <Fact label="Reported by">{reporters(i.distinctReporterCount)}, {i.reportCount} report{i.reportCount === 1 ? "" : "s"}</Fact>
            <Fact label="Deadline">{paused ? "Paused while reporters check the repair" : absoluteDateTime(i.effectiveDeadline)}</Fact>
            {i.escalationLevel > 0 && <Fact label="Escalated">Level {i.escalationLevel} of 4</Fact>}
            {i.reopenCount > 0 && <Fact label="Reopened">{i.reopenCount} time{i.reopenCount === 1 ? "" : "s"}</Fact>}
          </dl>
          <div className="issue-context-links">
            <Link href={`/issues?${mapQuery}`} className="text-dense underline">Open larger map</Link>
            <Link href={`/issues/${i.id}/cluster`} className="text-dense underline">How these reports were grouped</Link>
            {canCloseComplaint(session?.role, i.status) && <Link href={`/work?view=assignments&tab=${i.status === "RESOLVED" ? "ready_to_close" : "all"}&issue=${i.id}`} className="text-dense underline">Close complaint</Link>}
            {canModerate && !i.mergedIntoId && <details><summary className="text-dense">Staff tools</summary><Link href={`/supervisor/issues/${i.id}/cluster`} className="text-dense underline">Split or merge</Link><Link href={`/supervisor/issues/${i.id}`} className="text-dense underline">Moderate</Link></details>}
          </div>
          </>}</div>
          <div className="issue-panel-body" id="issue-activity-panel-updates" role="tabpanel" aria-labelledby="issue-activity-tab-updates" hidden={activity !== "updates"} tabIndex={0}>
            {session ? <IssueEngagement issueId={i.id} /> : <div><h2 className="text-heading">Updates and questions</h2><p className="mt-2 mb-3 text-dense text-ink-muted">Sign in to follow this complaint or answer questions from the department.</p><Button onClick={() => openSignIn()}>Sign in</Button></div>}
          </div>
        </section>
      </div>
    </PageShell>
  );
}

/** The newest steps stay on screen; the rest open on request. */
const RECENT_STEPS = 3;

function reportLabel(r: { sequence: number; landmark: string | null }) {
  return `Report ${r.sequence}${r.landmark ? `, ${nearPlace(r.landmark)}` : ""}`;
}

function ReportNote({ report }: { report: PublicReport }) {
  return (
    <div className="issue-report-note">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h3 className="text-meta font-semibold">Report {report.sequence}</h3><time className="text-meta text-ink-muted" dateTime={report.createdAt}>{absoluteDateTime(report.createdAt)}</time></div>
      <p className="text-dense whitespace-pre-wrap">{report.description?.trim() || "No description was given."}</p>
      {report.landmark && <p className="text-meta text-ink-muted">{nearPlace(report.landmark).replace(/^near/, "Near")}</p>}
    </div>
  );
}

function HistoryStep({ step }: { step: PublicHistoryEntry }) {
  return (
    <li>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><StatusRule status={step.toStatus} /><span className="text-meta text-ink-muted">by {step.actorRole.toLowerCase()}</span>
        <time className="text-meta text-ink-muted" dateTime={step.createdAt}>{absoluteDateTime(step.createdAt)}</time></div>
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
