"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { SectionTabs } from "@/components/SectionTabs";
import { TrendChart } from "@/components/charts/TrendChart";
import type { ApiError } from "@/lib/api";
import { ageLabel, reporters } from "@/lib/format";
import { useBreaching, useDashboardMetrics, useIssues, useWards } from "@/lib/queries";
import type { DashboardMetrics } from "@/lib/types";
import { MIN_ACTIVE_WEEKS, activeWeeks, weekly } from "@/lib/weekly";
import { ComplaintLine, ComplaintLines, SHOWN } from "./ComplaintLines";

const VIEWS = [
  { id: "recent", label: "Recent" },
  { id: "overdue", label: "Overdue" },
  { id: "most-reported", label: "Most reported" },
  { id: "wards", label: "Wards" },
  { id: "trends", label: "Trends" },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** The city's complaints, five ways. Only the chosen view mounts and asks the server. */
export function CityPanel({ first }: { first: View }) {
  const [view, setView] = useState<string>(first);
  const panels: Record<View, () => ReactNode> = {
    recent: () => <Recent />, overdue: () => <Overdue />, "most-reported": () => <MostReported />, wards: () => <Wards />, trends: () => <Trends />,
  };
  return (
    <section className="dashboard-detail surface-card" aria-label="City complaints">
      <SectionTabs label="City complaints" prefix="dashboard" items={[...VIEWS]} current={view} onChange={setView} />
      {VIEWS.map(({ id }) => (
        <div key={id} id={`dashboard-panel-${id}`} role="tabpanel" aria-labelledby={`dashboard-tab-${id}`} hidden={view !== id} tabIndex={0} className="dashboard-detail-body" data-view={id}>
          {view === id && panels[id]()}
        </div>
      ))}
    </section>
  );
}

const FAILED = "Not available right now. We will try again in a minute.";

function Recent() {
  const [ward, setWard] = useState("");
  const wards = useWards();
  const field = useId();
  const recent = useIssues({ ward: ward || undefined, limit: SHOWN });
  return (
    <>
      <div className="recent-controls">
        <label htmlFor={field} className="text-dense">Ward</label>
        <select id={field} value={ward} onChange={event => setWard(event.target.value)} className="text-dense">
          <option value="">All wards</option>
          {wards.data?.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <span className="recent-links">
          <Link href={ward ? `/issues?ward=${ward}` : "/issues"} className="ui-button" data-variant="link">See all</Link>
          <Link href="/issues?view=map" className="ui-button" data-variant="link">Map</Link>
        </span>
      </div>
      {recent.isPending && <LoadingState label="Loading recent complaints" />}
      {recent.isError && <ErrorState action="Loading recent complaints" problem={(recent.error as ApiError)?.problem} onRetry={() => void recent.refetch()} />}
      {recent.data?.items.length === 0 && <p className="text-dense">{ward ? "No complaints in this ward yet." : "No complaints yet. Be the first to report a problem."}</p>}
      {Boolean(recent.data?.items.length) && <ComplaintLines items={recent.data!.items} line={i => (
        <ComplaintLine key={i.id} href={`/issues/${i.id}`} category={i.categoryName} place={i.wardName} status={i.status} details={<span>{ageLabel(i.firstReportedAt)}</span>} />
      )} />}
    </>
  );
}

/** The live list of overdue complaints, most overdue first. */
function Overdue() {
  const breaching = useBreaching();
  if (breaching.isPending) return <LoadingState label="Loading overdue complaints" />;
  if (breaching.isError) return <ErrorState action="Loading overdue complaints" problem={(breaching.error as ApiError)?.problem} onRetry={() => void breaching.refetch()} />;
  if (breaching.data.length === 0) return <p className="text-dense">Nothing is past its deadline right now.</p>;
  return <ComplaintLines items={breaching.data} noun="overdue complaints" line={b => (
    <ComplaintLine key={b.id} href={`/issues/${b.id}`} category={b.categoryName} place={b.wardName} status={b.status}
      aside={<DeadlineCountdown status={b.status} effectiveDeadline={b.effectiveDeadline} />}
      details={<><span className="font-mono">{b.publicRef}</span><span>{reporters(b.distinctReporterCount)}{b.escalationLevel > 0 && `, escalated to level ${b.escalationLevel}`}</span></>} />
  )} />;
}

function MetricsView({ children }: { children: (m: DashboardMetrics) => ReactNode }) {
  const metrics = useDashboardMetrics();
  if (metrics.data) return children(metrics.data);
  if (metrics.isError) return <ErrorState action="Loading the dashboard figures" problem={(metrics.error as ApiError)?.problem} onRetry={() => void metrics.refetch()} />;
  return <LoadingState label="Loading the figures" />;
}

function MostReported() {
  return <MetricsView>{m => {
    if (m.topClusters === null) return <p className="text-dense text-ink-muted">{FAILED}</p>;
    if (m.topClusters.length === 0) return <p className="text-dense">No open complaints yet.</p>;
    return <ComplaintLines items={m.topClusters} noun="complaints" line={c => (
      <ComplaintLine key={c.id} href={`/issues/${c.id}`} category={c.categoryName} place={c.wardName} status={c.status}
        aside={<strong className="text-meta font-semibold">{reporters(c.distinctReporterCount)}</strong>}
        details={<><span className="font-mono">{c.publicRef}</span><span>{c.reportCount} reports</span></>} />
    )} />;
  }}</MetricsView>;
}

/** One link per ward: each ward has its own public page (blueprint 3.9). */
function Wards() {
  const wards = useWards();
  if (wards.isPending) return <LoadingState label="Loading the wards" />;
  if (wards.isError) return <ErrorState action="Loading wards" problem={(wards.error as ApiError)?.problem} onRetry={() => void wards.refetch()} />;
  return (
    <>
      <p className="text-dense text-ink-muted">Each ward has its own page, with the same figures, a map and the places where problems keep coming back.</p>
      <ul className="ward-links">{wards.data.map(w => <li key={w.id}><Link href={`/dashboard/wards/${w.id}`}>{w.name}</Link></li>)}</ul>
    </>
  );
}

function Trends() {
  return <MetricsView>{m => {
    if (!m.reportedVsResolved) return <p className="text-dense text-ink-muted">{FAILED}</p>;
    const weeks = weekly(m.reportedVsResolved);
    const active = activeWeeks(weeks);
    const full = weeks.filter(w => !w.partial).length;
    return (
      <TrendChart
        title="New and resolved complaints per week, last 90 days"
        fill
        unit="week"
        tooLittle={active >= MIN_ACTIVE_WEEKS ? undefined
          : `Not enough data to show a trend yet. Only ${active} of the last ${full} full weeks ${active === 1 ? "has" : "have"} any complaints, and a trend needs at least ${MIN_ACTIVE_WEEKS}.`}
        series={[
          { key: "reported", label: "New complaints", color: "var(--chart-context)", lineStyle: "dashed" },
          { key: "resolved", label: "Resolved", color: "var(--st-resolved)", lineStyle: "solid" },
        ]}
        rows={weeks}
      />
    );
  }}</MetricsView>;
}
