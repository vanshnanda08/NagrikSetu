"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/Button";
import { ConfirmButton } from "@/components/ConfirmButton";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingState } from "@/components/LoadingState";
import { MapCanvas, type MapMarker, type MapCircle } from "@/components/MapCanvas";
import { SectionTabs } from "@/components/SectionTabs";
import { StatusRule } from "@/components/StatusRule";
import { TextField } from "@/components/TextField";
import { TicketRef } from "@/components/TicketRef";
import { useAuth } from "@/lib/auth";
import { ApiError, isUnknownTicket, request } from "@/lib/api";
import { useIssue, useIssueReports } from "@/lib/queries";
import { absoluteDateTime, metres, reporters } from "@/lib/format";
import { invalidateAfterModeration, reviewCause } from "@/lib/moderation";
import { STATUS } from "@/lib/status";
import { useSignIn } from "@/lib/signInDialog";
import { useCanAct } from "@/lib/canAct";
import { isMovable } from "@/lib/moderation";
import type {
  ClusterGeometry,
  MergePreview,
  ModerationEntry,
  ModerationResult,
  PublicIssue,
  PublicReport,
  SplitPreview,
} from "@/lib/types";

/**
 * Split and merge (blueprint 3.18): the cluster inspector, made interactive.
 *
 * Select reports by clicking their pins, by shift-dragging a box on the map,
 * or from the list beneath it -- the list is the keyboard and touch path, and
 * the only one a screen reader can use. A selection is split into a new
 * issue; a second issue, found by its ticket reference, is merged into this
 * one.
 *
 * Both preview the result before committing, and the preview is the SERVER's
 * computation (POST .../preview), not one done here: the server is the only
 * authority on a centroid, and a client-side estimate that disagreed with
 * what was then committed would be worse than no preview at all.
 */
export default function SplitMergePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { session, initialising } = useAuth();
  const { openSignIn } = useSignIn();
  const issue = useIssue(id);
  const reports = useIssueReports(id);
  const isSupervisor = session?.role === "SUPERVISOR" || session?.role === "ADMIN";
  const canAct = useCanAct(id, isSupervisor);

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
        <h1 className="text-display">Split or merge</h1>
        <EmptyState
          message={session ? "Splitting and merging complaints is for supervisors and administrators." : "Sign in with a supervisor account to split or merge complaints."}
          {...(session ? {} : { actionLabel: "Sign in", onAction: openSignIn })}
        />
      </PageShell>
    );
  }
  if (issue.isPending || reports.isPending) {
    return (
      <PageShell wide>
        <LoadingState label="Loading the reports" />
      </PageShell>
    );
  }
  if (issue.isError || reports.isError) {
    const err = (issue.error ?? reports.error) as ApiError;
    return (
      <PageShell>
        {isUnknownTicket(err) ? (
          <h1 className="text-display">No such ticket</h1>
        ) : (
          <ErrorState action="Loading this complaint" problem={err?.problem} onRetry={() => void Promise.allSettled([issue.refetch(), reports.refetch()])} />
        )}
      </PageShell>
    );
  }

  if (canAct === undefined) {
    return (
      <PageShell>
        <LoadingState label="Checking your access" />
      </PageShell>
    );
  }
  if (canAct === false) {
    return (
      <PageShell>
        <h1 className="text-display">Split or merge</h1>
        <EmptyState message="This complaint belongs to another department or ward, so you cannot change it." actionLabel="Read the public record" actionHref={`/issues/${id}`} />
      </PageShell>
    );
  }
  return <Tool issue={issue.data} reports={reports.data} />;
}

const TASKS = [
  { id: "split", label: "Split" },
  { id: "merge", label: "Merge a duplicate" },
  { id: "log", label: "Changes made" },
];

function Tool({ issue, reports }: { issue: PublicIssue; reports: PublicReport[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [task, setTask] = useState("split");
  const [notice, setNotice] = useState<{ text: string; href?: string; linkText?: string } | null>(null);

  const toggle = (rid: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(rid)) next.delete(rid);
      else next.add(rid);
      return next;
    });

  const selectedIds = useMemo(() => reports.filter((r) => selected.has(r.id)).map((r) => r.id), [reports, selected]);
  const splittable = selectedIds.length > 0 && selectedIds.length < reports.length;
  const preview = useSplitPreview(issue.id, splittable ? selectedIds : null);

  const markers: MapMarker[] = [
    ...reports.map<MapMarker>((r) => ({
      id: r.id,
      lat: r.lat,
      lng: r.lng,
      kind: "report",
      // Selection is marked by the ring, not by a colour: colour means status.
      color: STATUS[issue.status].color,
      selected: selected.has(r.id),
      label: `Report ${r.sequence}${selected.has(r.id) ? ", selected" : ""}`,
      onClick: () => toggle(r.id),
    })),
    { id: "centroid", lat: issue.lat, lng: issue.lng, kind: "centroid", color: "var(--ink)", label: "Current centre" },
    ...(preview.data
      ? [
          { id: "p-remaining", lat: preview.data.remaining.lat, lng: preview.data.remaining.lng, kind: "centroid" as const, color: "var(--ink-muted)", label: "Centre after the split" },
          { id: "p-created", lat: preview.data.created.lat, lng: preview.data.created.lng, kind: "centroid" as const, color: "var(--ink-muted)", label: "Centre of the new issue" },
        ]
      : []),
  ];
  const circles: MapCircle[] = [{ lat: issue.lat, lng: issue.lng, radiusM: issue.clusterExtentCapM, style: "extentCap" }];

  const merged = issue.mergedIntoId !== null;
  const cause = issue.needsReview ? reviewCause(issue.reviewReason) : null;

  return (
    <PageShell wide>
      <header className="tool-head">
      <p className="text-meta"><Link href={`/work?view=review&issue=${issue.id}`} className="underline text-ink">← Back to complaints</Link></p>
      <h1 className="text-display">Split or merge</h1>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <TicketRef publicRef={issue.publicRef} issueId={issue.id} copyable />
        <StatusRule status={issue.status} audience="staff" />
      </div>
      <p className="text-dense text-ink-muted">
        {issue.categoryName} · {issue.wardName} · {reporters(issue.distinctReporterCount)} across {issue.reportCount} report
        {issue.reportCount === 1 ? "" : "s"} · up to {metres(issue.clusterExtentM)} from the middle, limit {metres(issue.clusterExtentCapM)}
      </p>
      </header>
      {cause && (
        <p className="mt-2 text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
          <strong>{cause.title}.</strong> {cause.explain}
        </p>
      )}

      {notice && (
        <p role="status" className="mt-4 text-body border-l-4 border-ink pl-3">
          {notice.text}{" "}
          {notice.href && (
            <Link href={notice.href} className="underline text-ink">
              {notice.linkText}
            </Link>
          )}
        </p>
      )}

      {merged ? (
        <p className="mt-6 text-body">
          This complaint was merged into{" "}
          <Link href={`/supervisor/issues/${issue.mergedIntoId}/cluster`} className="underline text-ink">
            {issue.mergedIntoRef}
          </Link>
          . Its reports are there now.
        </p>
      ) : !isMovable(issue.status) ? (
        <p className="mt-6 text-body">Reports can only be split or merged while a complaint is open. This one is not, so nothing here can be changed.</p>
      ) : (
        <>
          <SectionTabs label="Split or merge" prefix="grouping" items={TASKS} current={task} onChange={setTask} />
          <div id="grouping-panel-split" role="tabpanel" aria-labelledby="grouping-tab-split" tabIndex={0} hidden={task !== "split"} className="workspace-scroll">
          <div className="fill-columns split-tool">
          <section className="split-map">
            <MapCanvas
              center={{ lat: issue.lat, lng: issue.lng }}
              zoom={18}
              height={380}
              markers={markers}
              circles={circles}
              fitToMarkers
              onBoxSelect={(b) =>
                setSelected((s) => {
                  const next = new Set(s);
                  for (const r of reports) {
                    if (r.lat >= b.south && r.lat <= b.north && r.lng >= b.west && r.lng <= b.east) next.add(r.id);
                  }
                  return next;
                })
              }
            />
            <p className="mt-2 text-meta text-ink-muted">
              Choose a pin, or hold Shift and drag a box around several. The dotted ring is the widest group this
              category normally allows.
            </p>
          </section>

          <section className="split-reports">
            <div className="flex flex-wrap items-baseline gap-4">
              <h2 className="text-heading">Reports</h2>
              <span className="text-meta text-ink-muted">
                {selectedIds.length} of {reports.length} selected
              </span>
              {selectedIds.length > 0 && (
                <button type="button" className="ui-button -my-2" data-variant="link" onClick={() => setSelected(new Set())}>
                  Clear selection
                </button>
              )}
            </div>
            <ul className="fill-list mt-2 list-none p-0 border-t border-rule">
              {reports.map((r) => (
                <li key={r.id} className="border-b border-rule">
                  <label className="flex items-center gap-3 py-2 cursor-pointer" style={{ minHeight: "var(--hit-min)" }}>
                    <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="w-5 h-5" />
                    <span className="text-dense">
                      Report {r.sequence}
                      {r.landmark ? `, ${r.landmark}` : ""}
                    </span>
                    <span className="text-meta text-ink-muted">
                      ±{Math.round(r.gpsAccuracyM)} m · {absoluteDateTime(r.createdAt)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {preview.data && (
              <div className="split-result mt-3 grid grid-cols-2 gap-3">
                <Geometry title="Stays here" g={preview.data.remaining} />
                <Geometry title="New complaint" g={preview.data.created} />
              </div>
            )}
          </section>

          <SplitPanel
            issue={issue}
            selectedIds={selectedIds}
            total={reports.length}
            preview={preview.data ?? null}
            previewError={preview.error as ApiError | null}
            onDone={(r) => {
              setSelected(new Set());
              setNotice({
                text: `Done. ${r.relatedPublicRef} was created from the selected reports.`,
                href: `/supervisor/issues/${r.relatedIssueId}/cluster`,
                linkText: `Open ${r.relatedPublicRef}`,
              });
            }}
          />
          </div>
          </div>

          <div id="grouping-panel-merge" role="tabpanel" aria-labelledby="grouping-tab-merge" tabIndex={0} hidden={task !== "merge"} className="workspace-scroll">
          <MergePanel
            issue={issue}
            onDone={(sourceRef) => setNotice({ text: `Merged. ${sourceRef}'s reports are now on this complaint.` })}
          />
          </div>
          <div id="grouping-panel-log" role="tabpanel" aria-labelledby="grouping-tab-log" tabIndex={0} hidden={task !== "log"} className="workspace-scroll">
            <History issueId={issue.id} />
          </div>
        </>
      )}

      {merged && <div className="workspace-scroll" tabIndex={0} role="region" aria-label="Changes made here"><History issueId={issue.id} /></div>}
    </PageShell>
  );
}

function useSplitPreview(issueId: string, reportIds: string[] | null) {
  const { authed } = useAuth();
  return useQuery({
    queryKey: ["supervisor", "split-preview", issueId, reportIds],
    queryFn: () =>
      authed((token) =>
        request<SplitPreview>(`/supervisor/issues/${issueId}/split/preview`, {
          method: "POST",
          token,
          body: { reportIds },
        }),
      ),
    enabled: reportIds !== null,
    staleTime: 0,
    retry: false,
  });
}

function Geometry({ title, g }: { title: string; g: ClusterGeometry }) {
  return (
    <div className="geometry-card border border-rule p-3">
      <p className="text-dense font-semibold">{title}</p>
      <p className="mt-1 text-dense">
        {g.reportCount} report{g.reportCount === 1 ? "" : "s"} · {reporters(g.distinctReporters)}
      </p>
      <p className="text-meta text-ink-muted">
        {metres(g.extentM)} from the middle · place known to ±{metres(g.positionalUncertaintyM)}
      </p>
      <p className="text-meta text-ink-muted">Deadline counts from {absoluteDateTime(g.firstReportedAt)}</p>
    </div>
  );
}

function SplitPanel({
  issue,
  selectedIds,
  total,
  preview,
  previewError,
  onDone,
}: {
  issue: PublicIssue;
  selectedIds: string[];
  total: number;
  preview: SplitPreview | null;
  previewError: ApiError | null;
  onDone: (r: ModerationResult) => void;
}) {
  const { authed } = useAuth();
  const qc = useQueryClient();
  const [note, setNote] = useState("");

  const split = useMutation({
    mutationFn: () =>
      authed((token) =>
        request<ModerationResult>(`/supervisor/issues/${issue.id}/split`, {
          method: "POST",
          token,
          body: { reportIds: selectedIds, note: note.trim() || undefined },
        }),
      ),
    onSuccess: (r) => {
      invalidateAfterModeration(qc);
      setNote("");
      onDone(r);
    },
  });

  return (
    <section>
      <h2 className="text-heading">Move the selected reports to a new complaint</h2>
      {selectedIds.length === 0 && <p className="mt-2 text-dense text-ink-muted">{total === 1 ? "This complaint has only one report, so there is nothing to split." : "Select the reports that are a different problem."}</p>}
      {selectedIds.length > 0 && selectedIds.length === total && (
        <p className="mt-2 text-dense text-ink-muted">Leave at least one report on this complaint.</p>
      )}
      {previewError && <ErrorState action="Previewing the split" problem={previewError.problem} />}
      {preview && (
        <>
          <p className="mt-3 text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
            The selected reports move to a new complaint with their photos. Its deadline counts from its
            own first report, so it may start late. No report is deleted.
          </p>
          <div className="mt-3">
            <TextField label="Note (optional)" hint="Kept in the staff log." value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="mt-3">
            <Button onClick={() => split.mutate()} disabled={split.isPending}>
              {split.isPending ? "Splitting…" : `Move ${selectedIds.length} report${selectedIds.length === 1 ? "" : "s"} to a new complaint`}
            </Button>
          </div>
          {split.isError && <ErrorState action="Splitting" problem={(split.error as ApiError)?.problem} />}
        </>
      )}
    </section>
  );
}

function MergePanel({ issue, onDone }: { issue: PublicIssue; onDone: (sourceRef: string) => void }) {
  const { authed } = useAuth();
  const qc = useQueryClient();
  const [ref, setRef] = useState("");
  const [source, setSource] = useState<PublicIssue | null>(null);
  const [note, setNote] = useState("");
  const [sameProblem, setSameProblem] = useState(false);
  const [itself, setItself] = useState(false);

  const find = useMutation({
    mutationFn: (r: string) => request<PublicIssue>(`/public/issues/by-ref/${encodeURIComponent(r)}`),
    onSuccess: (s) => setSource(s),
  });

  const preview = useQuery({
    queryKey: ["supervisor", "merge-preview", issue.id, source?.id],
    queryFn: () =>
      authed((token) =>
        request<MergePreview>(`/supervisor/issues/${issue.id}/merge/preview`, {
          method: "POST",
          token,
          body: { sourceIssueId: source!.id },
        }),
      ),
    enabled: source !== null,
    staleTime: 0,
    retry: false,
  });

  const merge = useMutation({
    mutationFn: () =>
      authed((token) =>
        request<ModerationResult>(`/supervisor/issues/${issue.id}/merge`, {
          method: "POST",
          token,
          body: { sourceIssueId: source!.id, note: note.trim() || undefined, confirmFar: sameProblem },
        }),
      ),
    onSuccess: () => {
      invalidateAfterModeration(qc);
      onDone(source!.publicRef);
      setSource(null);
      setRef("");
      setNote("");
    },
  });

  // The answer opens below the button, which can be past the edge of the panel.
  const answer = useRef<HTMLDivElement | null>(null);
  const answered = Boolean(preview.data ?? preview.error);
  useEffect(() => { if (answered) answer.current?.scrollIntoView({ block: "nearest" }); }, [answered]);

  const findError = find.error as ApiError | null;

  return (
    <section className="merge-tool">
      <div>
      <h2 className="text-heading">Merge another complaint into this one</h2>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const wanted = ref.trim().toUpperCase();
          setSource(null);
          setSameProblem(false);
          setItself(wanted === issue.publicRef);
          if (wanted && wanted !== issue.publicRef) find.mutate(wanted);
        }}
      >
        <TextField
          label="Ticket number of the duplicate"
          hint="For example CT-2026-000123. Its reports move here."
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={!ref.trim() || find.isPending}>
          Find
        </Button>
      </form>
      {itself && <p role="alert" className="mt-2 text-dense" style={{ color: "var(--st-breached)" }}>That is this complaint. Enter the number of the other one.</p>}
      {findError && !itself &&
        (isUnknownTicket(findError) ? (
          <p className="mt-2 text-dense" style={{ color: "var(--st-breached)" }}>
            No complaint has that number.
          </p>
        ) : (
          <ErrorState action="Finding that issue" problem={findError.problem} />
        ))}

      {source && (
        <div ref={answer} className="mt-3">
          <p className="text-dense">
            <TicketRef publicRef={source.publicRef} issueId={source.id} /> {source.categoryName} · {source.wardName} ·{" "}
            {source.reportCount} report{source.reportCount === 1 ? "" : "s"}
          </p>
          {preview.isError && <ErrorState action="Previewing the merge" problem={(preview.error as ApiError)?.problem} />}
          {preview.data && <div className="mt-3"><Geometry title={`${issue.publicRef} after the merge`} g={preview.data} /></div>}
        </div>
      )}
      </div>

      {source && preview.data && (
        <>
            <div>
              {preview.data.tooFar && (
                <div className="border-l-4 pl-3" style={{ borderColor: "var(--st-breached)", maxWidth: "var(--measure-prose)" }} role="alert">
                  <p className="text-dense"><strong>These reports are far apart.</strong> They would be up to {metres(preview.data.extentM)} from
                    the middle of the group. This category normally allows {metres(preview.data.extentCapM)}. The pin moves to the
                    middle, which may not be where either problem is.</p>
                  <label className="mt-1 flex items-center gap-3 text-dense" style={{ minHeight: "var(--hit-min)" }}>
                    <input type="checkbox" className="w-5 h-5" checked={sameProblem} onChange={(e) => setSameProblem(e.target.checked)} />
                    I have checked: they are the same problem.
                  </label>
                </div>
              )}
            </div>
            <div>
              <p className="text-dense" style={{ maxWidth: "var(--measure-prose)" }}>
                The reports of {source.publicRef} move to {issue.publicRef}. {source.publicRef} is closed and its page
                points here, and the people who reported it are told. No report is deleted.
              </p>
              <div className="mt-3">
                <TextField label="Note (optional)" hint="Sent to the people who reported it and shown publicly." value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              </div>
              <div className="mt-3">
                <ConfirmButton
                  label={`Merge ${source.publicRef} into this one`}
                  question={`Merge ${source.publicRef} into ${issue.publicRef}? This cannot be undone in one step.`}
                  confirmLabel="Yes, merge them" busyLabel="Merging…"
                  busy={merge.isPending} disabled={preview.data.tooFar && !sameProblem}
                  onConfirm={() => merge.mutate()}
                />
              </div>
              {merge.isError && <ErrorState action="Merging" problem={(merge.error as ApiError)?.problem} />}
            </div>
        </>
      )}
    </section>
  );
}

const ACTION_WORD: Record<ModerationEntry["action"], string> = {
  CONFIRM: "Grouping confirmed",
  SPLIT: "Split",
  MERGE: "Merged",
  RECATEGORISE: "Category changed",
  REASSIGN_WARD: "Ward changed",
  REDACT: "Description hidden",
};

function History({ issueId }: { issueId: string }) {
  const { authed, session } = useAuth();
  const history = useQuery({
    queryKey: ["supervisor", "moderation", issueId, session?.userId],
    queryFn: () => authed((token) => request<ModerationEntry[]>(`/supervisor/issues/${issueId}/moderation`, { token })),
    staleTime: 0,
  });

  if (history.isPending) return <LoadingState label="Loading the log" />;
  if (history.isError) return <ErrorState action="Loading the log" problem={(history.error as ApiError)?.problem} />;
  if (history.data.length === 0) return <p className="text-dense text-ink-muted">Nothing has been changed yet.</p>;
  return (
    <section>
      <h2 className="text-heading">Changes made here</h2>
      <ol className="mt-2 list-none p-0 border-t border-rule">
        {history.data.map((e) => (
          <li key={e.id} className="border-b border-rule py-2 flex flex-wrap gap-x-4">
            <span className="text-dense font-semibold">{ACTION_WORD[e.action]}</span>
            <span className="text-meta text-ink-muted">by {e.actorRole.toLowerCase()}</span>
            {e.issueId !== issueId && <span className="text-meta text-ink-muted">(from the other side of this action)</span>}
            <span className="ml-auto text-meta text-ink-muted">{absoluteDateTime(e.createdAt)}</span>
            {e.note && <p className="w-full m-0 text-dense">{e.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
