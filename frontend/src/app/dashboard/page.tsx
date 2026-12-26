"use client";

import Link from "next/link";
import { PageShell } from "@/components/PageShell";
import { StaffOverview } from "@/components/work/StaffOverview";
import { LoadingState } from "@/components/LoadingState";
import { ComplaintTracker } from "@/components/ComplaintTracker";
import { InfoDialog } from "@/components/InfoDialog";
import { MetricTile } from "@/components/MetricTile";
import { ErrorState } from "@/components/ErrorState";
import { SkeletonTile } from "@/components/Skeleton";
import { CityPanel } from "@/components/dashboard/CityPanel";
import { MyReports } from "@/components/dashboard/MyReports";
import {
  useDashboardMetrics,
  useDashboardStream,
  useDashboardSummary,
  useDepartmentAccountability,
} from "@/lib/queries";
import { absoluteDateTime } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import { canSupervise } from "@/lib/navigation";
import type { ApiError } from "@/lib/api";
import type { DashboardMetrics, DashboardSummary, DepartmentAccountability } from "@/lib/types";

/**
 * The public dashboard: what this is and what to do, four figures, and the
 * city's complaints. On a laptop it fits one window (fit-window.css), so extra
 * figures and explanations open in dialogs.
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
 */
export default function DashboardPage() {
  const { session, initialising } = useAuth();
  if (initialising) return <PageShell wide className="open-page dashboard-page"><LoadingState label="Loading your overview" /></PageShell>;
  return session?.role === "STAFF" ? <StaffOverview /> : <CityDashboard />;
}

function CityDashboard() {
  const { session } = useAuth();
  const summary = useDashboardSummary();
  const metrics = useDashboardMetrics();
  useDashboardStream();
  const supervises = canSupervise(session?.role);
  const s = summary.data, m = metrics.data;

  const citizen = session?.role === "CITIZEN";

  return (
    <PageShell wide className={`open-page dashboard-page${citizen ? " dashboard-mine" : ""}`}>
      {session && (
        <div className="dashboard-greeting">
          <div>
            <h1 className="text-display">{supervises ? "City overview" : "What is happening with your reports"}</h1>
            <p>A student project with sample data, not a real city service.</p>
          </div>
          {supervises
            ? <Link href="/work" className="ui-button" data-variant="primary">Open complaints</Link>
            : <Link href="/report" className="ui-button" data-variant="primary">Report a problem</Link>}
        </div>
      )}
      {!session && <div className="dashboard-intro">
        <div className="dashboard-pitch">
          <h1 className="text-display">Report a street problem. Follow it until the people who reported it confirm the repair.</h1>
          <div className="dashboard-pitch-row">
            <Link href="/report" className="ui-button" data-variant="primary">Report a problem</Link>
            <div className="text-dense text-ink-muted">
              <p>Reports of the same problem nearby are grouped into one complaint.</p>
              <p>This is a student project with sample data, not a real city service.</p>
            </div>
          </div>
        </div>
        <ComplaintTracker />
      </div>}

      {citizen && <MyReports />}

      <section className="dashboard-figures" aria-label="Main figures">
        {summary.isPending && <span className="sr-only" aria-live="polite">Loading summary figures…</span>}
        {summary.isError && <ErrorState action="Loading the dashboard" problem={(summary.error as ApiError)?.problem} onRetry={() => void summary.refetch()} />}
        {metrics.isError && <ErrorState action="Loading the dashboard figures" problem={(metrics.error as ApiError)?.problem} onRetry={() => void metrics.refetch()} />}
        {summary.isPending && <SkeletonTile />}
        {s && <MetricTile label="Resolved" value={count(s.totalResolved)} trend="to date" />}
        {metrics.isPending && <MetricPlaceholders count={2} label="Loading resolution figures" />}
        {m && <HeadlineAggregates m={m} />}
        {summary.isPending && <SkeletonTile />}
        {s && <MetricTile label="Currently overdue" alert={Boolean(s.overdueCount)}
          {...(s.overdueCount === null ? { pending: FAILED } : { value: count(s.overdueCount), trend: "past the deadline" })} />}
        <div className="dashboard-figure-links">
          <InfoDialog label="More figures" wide><MoreFigures summary={s} /></InfoDialog>
          <InfoDialog label="About these figures"><AboutFigures metrics={m} /></InfoDialog>
        </div>
      </section>

      <CityPanel key={session?.userId ?? "guest"} first={supervises ? "overdue" : "recent"} />
    </PageShell>
  );
}

const FAILED = "Not available right now. We will try again in a minute.";
const count = (n: number) => n.toLocaleString("en-IN");

function MoreFigures({ summary: s }: { summary?: DashboardSummary }) {
  return (
    <>
      <div className="dashboard-metric-grid" data-pairs>
        {s && <>
          <MetricTile label="Most overdue ward"
            {...(s.topOverdueWard ? { value: count(s.topOverdueWard.count), trend: s.topOverdueWard.name } : { pending: "Nothing overdue in any ward." })} />
          <MetricTile label="Most overdue department"
            {...(s.topOverdueDepartment ? { value: count(s.topOverdueDepartment.count), trend: s.topOverdueDepartment.name } : { pending: "No department has overdue work." })} />
        </>}
        <DepartmentRecord />
      </div>
      {!!s?.closedWithoutResolution && <p className="mt-3 text-dense text-ink-muted">{count(s.closedWithoutResolution)} closed by an administrator before being resolved. They are not counted in these figures.</p>}
    </>
  );
}

function AboutFigures({ metrics: m }: { metrics?: DashboardMetrics }) {
  return (
    <div className="about-figures text-dense">
      <p><strong>Resolved</strong> counts repairs across the whole city, up to today.</p>
      <p><strong>Median resolution time</strong> runs from the first report to resolution. Half of the complaints took less time, half took more.</p>
      <p><strong>Fixed on time</strong> counts a repair as on time when the department claimed it before the deadline.</p>
      <p><strong>Currently overdue</strong> means past the deadline and not finished.</p>
      <p className="text-ink-muted">Days are calendar days in local time.{m && ` Figures generated ${absoluteDateTime(m.generatedAt)}.`}</p>
    </div>
  );
}

function HeadlineAggregates({ m }: { m: DashboardMetrics }) {
  const rt = m.resolutionTime;
  const sla = m.slaCompliance;
  const [value, unit] = rt?.overall.medianHours == null ? [] : duration(rt.overall.medianHours).split(" ");
  return (
    <>
      <MetricTile label="Median resolution time"
        {...(!rt ? { pending: FAILED }
          : value === undefined ? { pending: needs(m, rt.overall.resolved) }
            : { value, unit, trend: `from ${count(rt.overall.resolved)} complaints` })} />
      <MetricTile label="Fixed on time"
        {...(!sla ? { pending: FAILED }
          : sla.rate === null ? { pending: needs(m, sla.resolved) }
            : { value: `${Math.round(sla.rate * 100)}%`, trend: `${count(sla.onTime)} of ${count(sla.resolved)} repairs` })} />
    </>
  );
}

function MetricPlaceholders({ count, label }: { count: number; label: string }) {
  return <>
    <span className="sr-only" aria-live="polite">{label}…</span>
    {Array.from({ length: count }, (_, index) => <SkeletonTile key={index} />)}
  </>;
}

/** Hours as the coarse unit a reader acts on. */
function duration(hours: number): string {
  return hours >= 48 ? `${(hours / 24).toFixed(1)} days` : `${hours.toFixed(1)} hours`;
}

function needs(m: DashboardMetrics, have: number): string {
  const more = Math.max(1, m.minimumSample - have);
  return `Needs ${more} more resolved complaint${more === 1 ? "" : "s"} (${have} so far).`;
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
