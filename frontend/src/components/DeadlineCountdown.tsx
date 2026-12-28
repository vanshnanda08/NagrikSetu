"use client";

import { clockRunning, OVERDUE, type IssueStatus } from "@/lib/status";
import { absoluteDateTime, humaniseMs } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { StatusGlyph } from "./StatusRule";

/**
 * How long is left, in words a visitor understands.
 *
 * The deadline genuinely stops while reporters check a repair: the department
 * is not charged for that wait (`IssueStatus.clockRunning()` on the server). So
 * nothing ticks in that state, and the text says who everybody is waiting for.
 * Finished work shows when it was resolved, or nothing at all.
 *
 * `effectiveDeadline` is `dueAt + pausedSeconds`, computed once on the server.
 * It is used as it arrives, so there is only one definition of the deadline.
 *
 * The running clock is its own component so that a stopped one uses no timer:
 * hooks cannot be called conditionally.
 */

export interface DeadlineCountdownProps {
  status: IssueStatus;
  effectiveDeadline: string;
  resolvedAt?: string | null;
}

export function DeadlineCountdown({ status, effectiveDeadline, resolvedAt = null }: DeadlineCountdownProps) {
  if (clockRunning(status)) return <RunningClock effectiveDeadline={effectiveDeadline} />;
  if (status === "PENDING_VERIFICATION") {
    return <span className="text-meta" style={{ color: "var(--st-pending)" }}>Waiting for reporters</span>;
  }
  if (resolvedAt) return <span className="text-meta text-ink-muted">Resolved {absoluteDateTime(resolvedAt)}</span>;
  if (status === "CLOSED") return <span className="text-meta text-ink-muted">Closed before resolution</span>;
  return null;
}

function RunningClock({ effectiveDeadline }: { effectiveDeadline: string }) {
  const now = useNow();

  // Before the client clock is known, the absolute deadline: true, stable, and
  // the same on server and client, so hydration cannot mismatch.
  if (now === 0) {
    return (
      <span className="text-meta text-ink-muted">Due {absoluteDateTime(effectiveDeadline)}</span>
    );
  }

  const remaining = Date.parse(effectiveDeadline) - now;

  if (remaining < 0) {
    return (
      <span className="inline-flex items-center gap-1 text-meta font-semibold" style={{ color: OVERDUE.color }}>
        <StatusGlyph kind={OVERDUE.glyph} color={OVERDUE.color} />
        Overdue by {humaniseMs(remaining)}
      </span>
    );
  }

  // Within four hours of breach the row carries the pending treatment
  // (blueprint §3.14), so a crew can see what is about to go red rather than
  // only what already has.
  const nearBreach = remaining < 4 * 60 * 60 * 1000;
  return (
    <span
      className="text-meta"
      style={{ color: nearBreach ? "var(--st-pending)" : "var(--ink-muted)" }}
    >
      {humaniseMs(remaining)} left
    </span>
  );
}
