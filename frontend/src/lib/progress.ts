import { STATUS, type GlyphKey, type IssueStatus } from "./status";
import type { PublicHistoryEntry, PublicIssue } from "./types";

/**
 * The progress track on the complaint page.
 *
 * Built only from what was recorded: the public status history, plus the first
 * report and the resolution time on the complaint itself. Three rules keep it
 * honest:
 *
 *   - A step is "done" only when the history has an entry for it. Older
 *     complaints can be resolved with no history; their steps are "unknown".
 *   - After a reopening, work, checking and resolving start again. The earlier
 *     attempt stays in the history, but does not count here.
 *   - A complaint that was rejected, joined with another or closed early stops
 *     where it stopped. The steps it never reached are left out, not ticked.
 */
export type StopState =
  | "done"
  | "current"
  | "ahead"
  /** Started, then the complaint ended. */
  | "stopped"
  /** It must have happened, but nothing recorded it. */
  | "unknown"
  /** Citizens were asked and nobody answered in time. */
  | "unconfirmed"
  | "ended";

export interface ProgressStop {
  key: string;
  label: string;
  state: StopState;
  at: string | null;
  /** Short words under the label, when the date alone would mislead. */
  detail?: string;
  color: string;
  glyph: GlyphKey;
}

export interface ProgressTrack { stops: ProgressStop[]; note: string | null }

const STEPS: { status: IssueStatus; label: string }[] = [
  { status: "NEW", label: "Reported" },
  { status: "ACKNOWLEDGED", label: "Seen" },
  { status: "ASSIGNED", label: "Assigned" },
  { status: "IN_PROGRESS", label: "Work under way" },
  { status: "PENDING_VERIFICATION", label: "Citizens check" },
  { status: "RESOLVED", label: "Resolved" },
];
const WORK = 3, CHECK = 4, RESOLVED = 5;

type Facts = Pick<PublicIssue, "status" | "firstReportedAt" | "resolvedAt" | "resolvedWithoutVerification" | "mergedIntoId">;

export function progressTrack(issue: Facts, history: PublicHistoryEntry[]): ProgressTrack {
  const last = history.at(-1);
  const status = last?.toStatus ?? issue.status;
  const ended = status === "CLOSED" || status === "REJECTED";
  // Where the complaint was when it ended. Without a history, a resolution time still proves the repair.
  const reached = ended ? (last?.fromStatus ?? (issue.resolvedAt ? "RESOLVED" : "NEW")) : status;

  const reopenedAt = history.findLastIndex(h => h.toStatus === "REOPENED");
  const reopening = reopenedAt < 0 ? null : history[reopenedAt];
  const thisRound = history.slice(reopenedAt + 1);
  const position = reached === "REOPENED" ? WORK - 1 : STEPS.findIndex(s => s.status === reached);

  const stops = STEPS.map((step, index): ProgressStop => {
    const entry = (index < WORK ? history : thisRound).findLast(h => h.toStatus === step.status);
    const at = index === 0 ? issue.firstReportedAt : entry?.createdAt ?? (index === RESOLVED && position === RESOLVED ? issue.resolvedAt : null);
    const stop = { key: step.status, label: step.label, at, color: STATUS[step.status].color, glyph: STATUS[step.status].glyph };

    if (index > position) return { ...stop, state: "ahead", at: null };
    if (index === position && !ended && !reopeningIsCurrent(status) && index !== RESOLVED) return { ...stop, state: "current" };
    if (!at) return { ...stop, state: "unknown", detail: "Not recorded" };
    if (index === position && ended && (index === WORK || index === CHECK)) return { ...stop, state: "stopped", detail: "Not finished" };
    if (index === CHECK && issue.resolvedWithoutVerification) return { ...stop, state: "unconfirmed", detail: "Nobody replied" };
    return { ...stop, state: "done" };
  });

  if (reopening) {
    const times = history.filter(h => h.toStatus === "REOPENED").length;
    stops.splice(WORK, 0, {
      key: "REOPENED", label: "Reopened", at: reopening.createdAt, color: STATUS.REOPENED.color, glyph: STATUS.REOPENED.glyph,
      state: reopeningIsCurrent(status) ? "current" : "done", detail: times > 1 ? `${times} times` : undefined,
    });
  }

  if (ended) {
    if (reached !== "RESOLVED") stops.splice(stops.findLastIndex(s => s.state !== "ahead") + 1);
    stops.push({
      key: status,
      label: issue.mergedIntoId ? "Joined with another" : status === "REJECTED" ? "Rejected" : reached === "RESOLVED" ? "Closed" : "Closed early",
      state: "ended", at: last?.createdAt ?? null, color: STATUS[status].color, glyph: STATUS[status].glyph,
    });
  }

  return { stops, note: trackNote(status, last ?? null, reopening, Boolean(issue.mergedIntoId)) };
}

const reopeningIsCurrent = (status: IssueStatus) => status === "REOPENED";

/** One sentence for the two cases where the stops raise the question "why?". */
function trackNote(status: IssueStatus, last: PublicHistoryEntry | null, reopening: PublicHistoryEntry | null, merged: boolean): string | null {
  if (status === "REJECTED" && !merged) return last?.note ? `Why it was rejected: ${last.note}` : "No reason was recorded for the rejection.";
  if (!reopening || status === "RESOLVED" || status === "CLOSED" || status === "REJECTED") return null;
  return reopening.fromStatus === "RESOLVED"
    ? "The problem was reported again after it was resolved, so the repair starts again."
    : "Citizens said the repair did not fix the problem, so the repair starts again.";
}

/** Whether the repair photo on file belongs to an attempt that was later reopened. */
export function repairWasReopened(history: PublicHistoryEntry[]): boolean {
  const reopened = history.findLastIndex(h => h.toStatus === "REOPENED");
  return reopened >= 0 && !history.slice(reopened).some(h => h.toStatus === "PENDING_VERIFICATION");
}
