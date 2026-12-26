"use client";

import Link from "next/link";
import { PageShell } from "@/components/PageShell";
import { StaffOverview } from "@/components/work/StaffOverview";
import { Button } from "@/components/Button";
import { LoadingState } from "@/components/LoadingState";
import { ComplaintTracker } from "@/components/ComplaintTracker";
import { MetricTile } from "@/components/MetricTile";
import { ErrorState } from "@/components/ErrorState";
import { SkeletonTile } from "@/components/Skeleton";
import { SectionTabs } from "@/components/SectionTabs";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { StatusRule } from "@/components/StatusRule";
import { TrendChart } from "@/components/charts/TrendChart";
import {
  useBreaching,
  useDashboardMetrics,
  useDashboardStream,
  useDashboardSummary,
  useDepartmentAccountability,
  useWards,
} from "@/lib/queries";
import { useState, type ReactNode } from "react";
import { absoluteDateTime, reporters } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { canSupervise } from "@/lib/navigation";
import type { ApiError } from "@/lib/api";
import type { DashboardMetrics, DepartmentAccountability } from "@/lib/types";

const DETAIL_VIEWS = [
  { id: "trends", label: "Trends" },
  { id: "overdue", label: "Overdue" },
  { id: "most-reported", label: "Most reported" },
  { id: "wards", label: "Wards" },
];

/**
 * The public dashboard: four main figures, four more on request, and one card
 * of details.
 *
 * Three requests, each failing on its own: the summary, the aggregates
 * (/dashboard/metrics, every section of which can be null) and the
 * per-department record. A failing median cannot blank the overdue count.
 *
 * The overdue figure and list follow the event stream; everything else
 * refetches every 60 seconds.
 *
 * Below the minimum sample a figure is withheld and its tile says how many
 * more resolved complaints it needs. A median of three is an anecdote.
 *
 * Charts use the resolved status green and one neutral grey. Red against green
 * measured almost the same colour to roughly one man in twelve.
 */
export default function DashboardPage() {
  const { session, initialising } = useAuth();
  if (initialising) return <PageShell wide className="open-page"><LoadingState label="Loading your overview" /></PageShell>;
  return session?.role === "STAFF" ? <StaffOverview /> : <CityDashboard />;
}

function CityDashboard() {
  const { session } = useAuth();
  const summary = useDashboardSummary();
  const metrics = useDashboardMetrics();
  const [view, setView] = useState("trends");
  useDashboardStream();

  const s = summary.data;
  return (
    <PageShell wide className="open-page">
      <div className="dashboard-intro">
        <div className="dashboard-pitch">
          <h1 className="text-display">People report street problems, nearby reports become one complaint, and citizens confirm the repair.</h1>
          <p className="text-dense text-ink-muted">NagrikSetu is a student project with sample data. It is not a real city service.</p>
          {canSupervise(session?.role)
            ? <Link href="/work" className="ui-button" data-variant="primary">Open complaints</Link>
            : <div className="dashboard-actions">
                <Link href="/report" className="ui-button" data-variant="primary">Report a problem</Link>
                {session && <Link href="/me/reports" className="ui-button" data-variant="secondary">Track my reports</Link>}
              </div>}
        </div>
        {!session && <ComplaintTracker />}
      </div>

      <section aria-label="Main figures">
        <div className="dashboard-metric-grid">
          {summary.isPending && <MetricPlaceholders count={2} label="Loading summary figures" />}
          {summary.isError && (
            <ErrorState action="Loading the dashboard" problem={(summary.error as ApiError)?.problem} onRetry={() => void summary.refetch()} />
          )}
          {s && <>
            <MetricTile label="Currently overdue" alert={Boolean(s.overdueCount)}
              {...(s.overdueCount === null
                ? { pending: FAILED }
                : { value: count(s.overdueCount), trend: "Past the deadline and not finished" })} />
            <MetricTile label="Resolved to date" value={count(s.totalResolved)} trend="Across the whole city" />
          </>}
          {metrics.isPending && <MetricPlaceholders count={2} label="Loading resolution figures" />}
          {metrics.isError && (
            <ErrorState action="Loading the dashboard figures" problem={(metrics.error as ApiError)?.problem} onRetry={() => void metrics.refetch()} />
          )}
          {metrics.data && <HeadlineAggregates m={metrics.data} />}
        </div>
        <details className="dashboard-more">
          <summary>More figures</summary>
          <div className="dashboard-metric-grid">
            {s && <>
              <MetricTile label="Most overdue ward"
                {...(s.topOverdueWard
                  ? { value: count(s.topOverdueWard.count), trend: s.topOverdueWard.name }
                  : { pending: "Nothing overdue in any ward." })} />
              <MetricTile label="Most overdue department"
                {...(s.topOverdueDepartment
                  ? { value: count(s.topOverdueDepartment.count), trend: s.topOverdueDepartment.name }
                  : { pending: "No department has overdue work." })} />
            </>}
            <DepartmentRecord />
          </div>
          {!!s?.closedWithoutResolution && <p className="text-meta text-ink-muted">{count(s.closedWithoutResolution)} closed by an administrator before being resolved. They are not counted in these figures.</p>}
        </details>
      </section>

      <section className="dashboard-detail surface-card" aria-label="City details">
        <SectionTabs label="City details" prefix="dashboard" items={DETAIL_VIEWS} current={view} onChange={setView} />
        <DetailPanel id="trends" current={view}>
          <MetricsSection query={metrics}>{(m) => <Trends m={m} />}</MetricsSection>
        </DetailPanel>
        <DetailPanel id="overdue" current={view}><Breaching /></DetailPanel>
        <DetailPanel id="most-reported" current={view}>
          <MetricsSection query={metrics}>{(m) => <MostReported m={m} />}</MetricsSection>
        </DetailPanel>
        <DetailPanel id="wards" current={view}><WardPages /></DetailPanel>

        {metrics.data && (
          <details className="dashboard-notes text-meta text-ink-muted">
            <summary>About these figures</summary>
            <p>
              Figures generated {absoluteDateTime(metrics.data.generatedAt)}. Days are calendar days in
              local time. Resolution time runs from the first report to resolution. A fix counts as on time
              when the department claimed it before the deadline.
            </p>
          </details>
        )}
      </section>
    </PageShell>
  );
}

const count = (n: number) => n.toLocaleString("en-IN");

/** Only the chosen view mounts, so a chart measures a visible area. */
function DetailPanel({ id, current, children }: { id: string; current: string; children: ReactNode }) {
  return (
    <div id={`dashboard-panel-${id}`} role="tabpanel" aria-labelledby={`dashboard-tab-${id}`} hidden={current !== id} tabIndex={0} className="dashboard-detail-body">
      {current === id && children}
    </div>
  );
}

function MetricsSection({ query, children }: { query: ReturnType<typeof useDashboardMetrics>; children: (m: DashboardMetrics) => ReactNode }) {
  if (query.data) return children(query.data);
  if (query.isError) return <ErrorState action="Loading the dashboard figures" problem={(query.error as ApiError)?.problem} onRetry={() => void query.refetch()} />;
  return <LoadingState label="Loading the figures" />;
}

/** One link per ward: each ward has its own public page (blueprint 3.9). */
function WardPages() {
  const wards = useWards();
  if (wards.isPending) return <p className="text-dense text-ink-muted">Loading the wards…</p>;
  if (wards.isError || !wards.data) {
    return <ErrorState action="Loading wards" problem={(wards.error as ApiError)?.problem} onRetry={() => void wards.refetch()} />;
  }
  return (
    <>
      <p className="mt-1 text-dense text-ink-muted" style={{ maxWidth: "var(--measure-prose)" }}>
        Each ward has its own page, with the same figures, a map and the places where problems keep coming back.
      </p>
      <ul className="dashboard-list mt-2">
        {wards.data.map((w) => (
          <li key={w.id}>
            <Link href={`/dashboard/wards/${w.id}`} className="underline">
              {w.name}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function MetricPlaceholders({ count, label }: { count: number; label: string }) {
  return <>
    <span className="sr-only" aria-live="polite">{label}…</span>
    {Array.from({ length: count }, (_, index) => <SkeletonTile key={index} />)}
  </>;
}

/**
 * The live list of overdue complaints, most overdue first. The first eight are
 * shown: on a bad day all twenty push every chart off the first screens, and
 * the rest are one tap away rather than gone.
 */
const BREACHING_SHOWN = 8;

function Breaching() {
  const breaching = useBreaching();
  const [all, setAll] = useState(false);

  return (
    <div>
      {breaching.isPending && <LoadingState label="Loading overdue complaints" />}
      {breaching.isError && (
        <ErrorState
          action="Loading overdue complaints"
          problem={(breaching.error as ApiError)?.problem}
          onRetry={() => void breaching.refetch()}
        />
      )}
      {breaching.data && breaching.data.length === 0 && (
        <p className="mt-2 text-body">Nothing is past its deadline right now.</p>
      )}
      {breaching.data && breaching.data.length > 0 && (
        <ol className="dashboard-list">
          {(all ? breaching.data : breaching.data.slice(0, BREACHING_SHOWN)).map((b) => (
            <li key={b.id}>
              <StatusRule status={b.status} />
              <div className="dashboard-list-title">
                <Link href={`/issues/${b.id}`} className="font-semibold underline">{b.categoryName}</Link> · {b.wardName}
                <p className="text-meta text-ink-muted">
                  <span className="font-mono">{b.publicRef}</span>{b.departmentName ? ` · ${b.departmentName}` : ""} · {reporters(b.distinctReporterCount)}
                  {b.escalationLevel > 0 && ` · escalated to level ${b.escalationLevel}`}
                </p>
              </div>
              <DeadlineCountdown status={b.status} effectiveDeadline={b.effectiveDeadline} />
            </li>
          ))}
        </ol>
      )}
      {breaching.data && breaching.data.length > BREACHING_SHOWN && (
        <Button
          variant="link"
          className="mt-2"
          aria-expanded={all}
          onClick={() => setAll((a) => !a)}
        >
          {all ? "Show the most overdue only" : `Show all ${breaching.data.length} overdue complaints`}
        </Button>
      )}
    </div>
  );
}

/** Hours as the coarse unit a reader acts on. */
function duration(hours: number): string {
  return hours >= 48 ? `${(hours / 24).toFixed(1)} days` : `${hours.toFixed(1)} hours`;
}

function needs(m: DashboardMetrics, have: number): string {
  const more = Math.max(1, m.minimumSample - have);
  return `Needs ${more} more resolved complaint${more === 1 ? "" : "s"} (${have} so far).`;
}

const FAILED = "Not available right now. We will try again in a minute.";

function HeadlineAggregates({ m }: { m: DashboardMetrics }) {
  const rt = m.resolutionTime;
  const sla = m.slaCompliance;
  return (
    <>
        <MetricTile
          label="Median resolution time"
          {...(!rt
            ? { pending: FAILED }
            : rt.overall.medianHours === null
              ? { pending: needs(m, rt.overall.resolved) }
              : {
                  value: duration(rt.overall.medianHours).split(" ")[0],
                  unit: duration(rt.overall.medianHours).split(" ")[1],
                  trend: `${rt.overall.resolved.toLocaleString("en-IN")} complaints, from first report`,
                })}
        />
        <MetricTile
          label="Fixed on time"
          {...(!sla
            ? { pending: FAILED }
            : sla.rate === null
              ? { pending: needs(m, sla.resolved) }
              : {
                  value: `${Math.round(sla.rate * 100)}%`,
                  trend: `${sla.onTime.toLocaleString("en-IN")} of ${sla.resolved.toLocaleString("en-IN")} fixes claimed before the deadline`,
                })}
        />
    </>
  );
}

function Trends({ m }: { m: DashboardMetrics }) {
  if (!m.reportedVsResolved) return <p className="text-dense text-ink-muted">{FAILED}</p>;
  return (
    <>
      <h2 className="text-heading">New and resolved complaints</h2>
      <p className="mt-1 mb-3 text-dense text-ink-muted">When the dashed line is higher, more complaints arrived that day than were resolved.</p>
      <TrendChart
        title="New and resolved complaints per day, last 90 days"
        height={260}
        series={[
          { key: "reported", label: "New complaints", color: "var(--chart-context)", lineStyle: "dashed" },
          { key: "resolved", label: "Resolved", color: "var(--st-resolved)", lineStyle: "solid" },
        ]}
        rows={m.reportedVsResolved}
      />
    </>
  );
}

function MostReported({ m }: { m: DashboardMetrics }) {
  if (m.topClusters === null) return <p className="text-dense text-ink-muted">{FAILED}</p>;
  if (m.topClusters.length === 0) return <p className="text-body">No open complaints yet.</p>;
  return (
    <ol className="dashboard-list">
      {m.topClusters.map((c) => (
        <li key={c.id}>
          <StatusRule status={c.status} />
          <div className="dashboard-list-title">
            <Link href={`/issues/${c.id}`} className="font-semibold underline">{c.categoryName}</Link> · {c.wardName}
            <p className="text-meta text-ink-muted"><span className="font-mono">{c.publicRef}</span></p>
          </div>
          <span><strong className="font-semibold">{reporters(c.distinctReporterCount)}</strong> · {c.reportCount} reports</span>
        </li>
      ))}
    </ol>
  );
}

/** A share as a whole percentage. Never called with a zero denominator. */
function pct(part: number, whole: number): string {
  return `${Math.round((part / whole) * 100)}%`;
}

/**
 * How claimed fixes fared with citizens, city-wide and per department.
 *
 * The two rates have different denominators, deliberately (see
 * IssueRepository.findDepartmentAccountability): unverified is out of issues
 * resolved, reopened is out of fixes ever claimed. A null rate is a department
 * with no denominator yet, and it says so in words -- "0%" would claim a
 * perfect record nobody has earned.
 */
function DepartmentRecord() {
  const departments = useDepartmentAccountability();

  if (departments.isPending) return <MetricPlaceholders count={2} label="Loading the department figures" />;

  if (departments.isError) {
    return (
      <ErrorState
        action="Loading the department figures"
        problem={(departments.error as ApiError)?.problem}
        onRetry={() => void departments.refetch()}
      />
    );
  }

  const rows = departments.data;
  const total = (f: (d: DepartmentAccountability) => number) => rows.reduce((n, d) => n + f(d), 0);
  const resolved = total((d) => d.resolved);
  const unverified = total((d) => d.resolvedWithoutVerification);
  const claimed = total((d) => d.fixesClaimed);
  const reopened = total((d) => d.reopened);

  return (
    <>
        <MetricTile
          label="Reopen rate"
          {...(claimed === 0
            ? { pending: "Waiting for the first repair." }
            : {
                value: pct(reopened, claimed),
                trend: `${reopened.toLocaleString("en-IN")} of ${claimed.toLocaleString("en-IN")} fixes were reopened`,
              })}
        />
        <MetricTile
          label="Resolved without citizen confirmation"
          {...(resolved === 0
            ? { pending: "Waiting for the first resolved complaint." }
            : {
                value: pct(unverified, resolved),
                trend: `${unverified.toLocaleString("en-IN")} of ${resolved.toLocaleString("en-IN")} resolved complaints`,
              })}
        />
    </>
  );

}
