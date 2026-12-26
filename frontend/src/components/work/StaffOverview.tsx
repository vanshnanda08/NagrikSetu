"use client";

import { PROJECT_NOTE } from "@/lib/projectNote";
import { workflowRefresh } from "@/lib/workflowRefresh";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/Button";
import { MetricTile } from "@/components/MetricTile";
import { SectionTabs } from "@/components/SectionTabs";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { InfoDialog } from "@/components/InfoDialog";
import { ComplaintLine, ComplaintLines } from "@/components/dashboard/ComplaintLines";
import { StatusRule } from "@/components/StatusRule";
import { ErrorState } from "@/components/ErrorState";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonTile } from "@/components/Skeleton";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { absoluteDateTime, timeAgo } from "@/lib/format";
import { workHref } from "@/lib/navigation";
import type { StaffOverview as Overview } from "@/lib/types";

const VIEWS = [
  { id: "mine", label: "My priorities" },
  { id: "department", label: "Department priorities" },
  { id: "workload", label: "Workload by status" },
];
const count = (value: number) => value.toLocaleString("en-IN");

/** Operational context for the signed-in crew member; scope is enforced by the API. */
export function StaffOverview() {
  const { session, authed } = useAuth();
  const [selection, setSelection] = useState<string | null>(null);
  const overview = useQuery({
    ...workflowRefresh,
    queryKey: ["staff", "overview", session?.userId],
    queryFn: () => authed(token => request<Overview>("/staff/overview", { token })),
    enabled: session?.role === "STAFF",
  });
  const data = overview.data;
  const view = selection ?? (data?.personal.open ? "mine" : "department");
  const rows = data ? (view === "mine" ? data.myPriorities : data.departmentPriorities) : [];
  const total = data ? (view === "mine" ? data.personal.open : data.departmentWork.open) : 0;
  const queueHref = workHref("", { view: "mine", tab: view === "mine" ? "mine" : "all" });

  return <PageShell wide className="open-page dashboard-page">
    <div className="dashboard-greeting">
      <div>
        <h1 className="text-display">Department overview</h1>
        <p>{data ? `${data.department.name} · ${data.ward?.name ?? "All wards"}` : "Your work and your department’s work."}</p>
        <p>{PROJECT_NOTE}</p>
      </div>
      <div className="dashboard-actions">
      {data && <InfoDialog label="Department figures" wide>
        <div className="dashboard-metric-grid" data-pairs>
          <MetricTile label="Department open" value={count(data.departmentWork.open)} trend="All active complaints you can see" />
          <MetricTile label="Department overdue" value={count(data.departmentWork.overdue)} trend="Not counting repairs being checked" />
          <MetricTile label="Needs a crew member" value={count(data.departmentWork.needsAssignment)} trend="Your supervisor assigns these" />
          <MetricTile label="Waiting for reporters" value={count(data.departmentWork.awaitingVerification)} trend="Repairs being checked by citizens" />
        </div>
      </InfoDialog>}
      <Button type="button" variant="secondary" onClick={() => void overview.refetch()} disabled={overview.isFetching}>
        <RefreshCw size={16} aria-hidden="true" />{overview.isFetching ? "Refreshing…" : "Refresh"}
      </Button>
      </div>
    </div>

    {overview.isError && <ErrorState action="Loading your department overview" problem={(overview.error as ApiError)?.problem} onRetry={() => void overview.refetch()} />}
    {overview.isPending && <>
      <span className="sr-only" aria-live="polite">Loading your work…</span>
      <div className="dashboard-metric-grid">{Array.from({ length: 4 }, (_, index) => <SkeletonTile key={index} />)}</div>
    </>}
    {data && <>
      <section aria-label="Your work and department figures">
        <div className="dashboard-metric-grid">
          <MetricTile label="Your open work" value={count(data.personal.open)} trend={`${count(data.personal.awaitingVerification)} waiting for reporters`} />
          <MetricTile label="Your overdue work" value={count(data.personal.overdue)} alert={data.personal.overdue > 0} trend="Past the deadline" />
          <MetricTile label="Ready to start" value={count(data.personal.readyToStart)} trend="Assigned to you or reopened" />
          <MetricTile label="In progress" value={count(data.personal.inProgress)} trend="Repairs you are working on" />
        </div>
      </section>

      <section className="dashboard-detail surface-card" aria-label="Work priorities">
        <SectionTabs label="Work priorities" prefix="staff-overview" items={VIEWS} current={view} onChange={setSelection} />
        {VIEWS.map(({ id }) => <div key={id} id={`staff-overview-panel-${id}`} role="tabpanel" aria-labelledby={`staff-overview-tab-${id}`} hidden={view !== id} tabIndex={0} className="dashboard-detail-body">
          {view === id && (id === "workload" ? <table className="staff-workload-table">
            <caption className="sr-only">Open complaints by status, department total and assigned to you</caption>
            <thead><tr><th scope="col">Status</th><th scope="col">Department</th><th scope="col">Yours</th></tr></thead>
            <tbody>{data.stages.map(stage => <tr key={stage.status}>
              <th scope="row"><StatusRule status={stage.status} audience="staff" /></th>
              <td>{count(stage.total)}</td><td>{count(stage.mine)}</td>
            </tr>)}</tbody>
            <tfoot><tr><th scope="row">Total open</th><td>{count(data.departmentWork.open)}</td><td>{count(data.personal.open)}</td></tr></tfoot>
          </table> : <>
            {rows.length > 0 && <p className="text-meta text-ink-muted">The {rows.length} most urgent of {count(total)}.</p>}
            {rows.length === 0 && <EmptyState message={id === "mine" ? "Nothing is assigned to you. See Department priorities for other open work." : "Your department has no open complaints."} />}
            <ComplaintLines key={id} items={rows} line={row => <ComplaintLine key={row.id}
              href={workHref("", { view: "mine", tab: id === "mine" ? "mine" : "all", issue: row.id })}
              category={row.categoryName} place={row.wardName} status={row.status} audience="staff"
              aside={<DeadlineCountdown status={row.status} effectiveDeadline={row.effectiveDeadline} />}
              details={<><span className="font-mono">{row.publicRef}</span><span>{timeAgo(row.firstReportedAt)}</span></>}
            />} />
          </>)}
        </div>)}
        <div className="staff-overview-footer">
          <Link href={queueHref} className="ui-button" data-variant="secondary">{view === "mine" ? "Open my work" : "Open department work"}</Link>
          <p className="text-meta text-ink-muted">Updated {absoluteDateTime(data.generatedAt)}</p>
        </div>
      </section>
    </>}
  </PageShell>;
}
