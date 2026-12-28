"use client";

import { workflowRefresh } from "@/lib/workflowRefresh";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ComplaintsShell } from "./ComplaintsShell";
import { WorkIssuePanel } from "./WorkIssuePanel";
import { WorkRow } from "./WorkRow";
import { QueueSortControl, workQueueSort } from "./QueueSortControl";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/lib/auth";
import { ApiError, request } from "@/lib/api";
import { workHref } from "@/lib/navigation";
import type { QueueRow } from "@/lib/types";

const TABS = [
  { value: "mine", label: "Assigned to me" },
  { value: "unassigned", label: "Unassigned" },
  { value: "all", label: "All open" },
];
const PAGE = 50;

export function WorkQueue() {
  const params = useSearchParams();
  const { session, authed } = useAuth();
  const requestedTab = params.get("tab");
  const tab = TABS.some(item => item.value === requestedTab) ? requestedTab! : "mine";
  const selectedId = params.get("issue");
  const sort = workQueueSort(params.get("sort"));
  const requestedOffset = Number(params.get("queueOffset"));
  const offset = Number.isSafeInteger(requestedOffset) && requestedOffset >= 0 && requestedOffset <= 2_000_000_000 ? requestedOffset : 0;
  const listRef = useRef<HTMLDivElement>(null);
  const queue = useQuery({
    ...workflowRefresh,
    queryKey: ["staff", "queue", tab, session?.userId, offset, sort],
    // One lookahead row tells us whether another page exists without inventing a total.
    queryFn: () => authed(token => request<QueueRow[]>(`/staff/queue?tab=${tab}&limit=${PAGE + 1}&offset=${offset}&sort=${sort}`, { token })),
    enabled: Boolean(session && session.role !== "CITIZEN"),
    staleTime: 30_000,
  });
  const rows = queue.data?.slice(0, PAGE);
  const hasNext = (queue.data?.length ?? 0) > PAGE;
  useEffect(() => {
    const list = listRef.current;
    const selected = list?.querySelector<HTMLElement>('[data-selected="true"]');
    if (list && selected) list.scrollTop += selected.getBoundingClientRect().top - list.getBoundingClientRect().top;
  }, [selectedId, queue.data]);
  return <ComplaintsShell view="mine">
    <div className="work-toolbar">
      <nav className="work-queue-tabs" aria-label="Queue filters">
        {TABS.map(item => <Link key={item.value} href={workHref(params.toString(), { view: "mine", tab: item.value, issue: null, queueOffset: null })} scroll={false} aria-current={tab === item.value ? "page" : undefined}>{item.label}</Link>)}
      </nav>
      <QueueSortControl />
    </div>
    <div className={`work-master-detail${selectedId ? " has-selection" : ""}`}>
      <section className="work-queue" aria-label="Work queue">
        <h2 className="sr-only">My work</h2>
        {rows && <p className="work-queue-heading" aria-live="polite">{offset === 0 && !hasNext ? `${rows.length} complaint${rows.length === 1 ? "" : "s"}` : rows.length ? `${offset + 1}–${offset + rows.length}${hasNext ? ", more on the next page" : ""}` : "No complaints on this page"}</p>}
        {queue.isPending && <LoadingState label="Loading your queue" />}
        {queue.isError && <ErrorState action="Loading the queue" problem={(queue.error as ApiError)?.problem} onRetry={() => void queue.refetch()} />}
        {rows?.length === 0 && <EmptyState message={offset ? "No more complaints on this page. The queue may have changed." : tab === "mine" ? "Nothing assigned to you." : tab === "unassigned" ? "Everything open in your department is assigned." : "No open work in your department."}
          actionLabel={offset ? "Back to first page" : tab === "all" ? "Explore public issues" : "See all open work"} actionHref={offset ? workHref(params.toString(), { queueOffset: null, issue: null }) : tab === "all" ? "/issues" : workHref(params.toString(), { view: "mine", tab: "all", queueOffset: null, issue: null })} />}
        {rows && rows.length > 0 && <div ref={listRef} key={`${tab}:${offset}:${sort}`} className="work-list" tabIndex={0} role="region" aria-label="Sorted complaints">
          <ol className="list-none p-0 m-0">{rows.map(row => <WorkRow key={row.id} row={row} selected={selectedId === row.id} href={workHref(params.toString(), { view: "mine", issue: row.id })} />)}</ol>
        </div>}
        {(hasNext || offset > 0) && <nav className="work-queue-pagination" aria-label="Work queue pages">
          {offset > 0 ? <Link className="ui-button" data-variant="secondary" scroll={false} href={workHref(params.toString(), { queueOffset: offset > PAGE ? String(offset - PAGE) : null, issue: null })}>Previous</Link> : <span className="text-meta text-ink-muted" aria-disabled="true">Previous</span>}
          {hasNext ? <Link className="ui-button" data-variant="secondary" scroll={false} href={workHref(params.toString(), { queueOffset: String(offset + PAGE), issue: null })}>Next</Link> : <span className="text-meta text-ink-muted" aria-disabled="true">Next</span>}
        </nav>}
      </section>
      {selectedId ? <WorkIssuePanel issueId={selectedId} closeHref={workHref(params.toString(), { issue: null })} /> : <div className="work-empty-detail"><h2 className="text-heading">Select a complaint</h2><p className="text-dense text-ink-muted mt-2">You will see what to do next here.</p></div>}
    </div>
  </ComplaintsShell>;
}
