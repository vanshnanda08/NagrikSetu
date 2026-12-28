import Link from "next/link";
import type { IssueStatus } from "@/lib/status";
import { StatusRule } from "./StatusRule";
import { DeadlineCountdown } from "./DeadlineCountdown";
import { PriorityBadge } from "./PriorityBadge";
import type { Priority } from "@/lib/types";

/**
 * One row of a complaint list: status and deadline, what and where, then one
 * line of details. A row, not a card, so a phone shows several at once. The
 * ticket number never hides: it is what a person has written on paper.
 */

export interface IssueRowProps {
  id: string;
  publicRef: string;
  categoryName: string;
  wardName: string;
  status: IssueStatus;
  distinctReporterCount: number;
  ageLabel: string;
  effectiveDeadline: string;
  resolvedAt?: string | null;
  landmark?: string | null;
  audience?: "public" | "staff";
  priority?: Priority;
  priorityScore?: number;
  href?: string;
  /** Carries the stagger index (`--i`) when rendered inside `.u-stagger`. */
  style?: React.CSSProperties;
}

export function IssueRow({
  id,
  publicRef,
  categoryName,
  wardName,
  status,
  distinctReporterCount,
  ageLabel,
  effectiveDeadline,
  resolvedAt = null,
  landmark,
  audience = "public",
  priority,
  priorityScore,
  href,
  style,
}: IssueRowProps) {
  return (
    <Link
      href={href ?? `/issues/${id}`}
      className="issue-row block border-b border-rule no-underline text-ink u-press"
      style={style}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <StatusRule status={status} audience={audience} />
        <DeadlineCountdown status={status} effectiveDeadline={effectiveDeadline} resolvedAt={resolvedAt} />
      </div>
      <p className="mt-1 text-body"><strong className="font-semibold">{categoryName}</strong> · {wardName}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 text-meta text-ink-muted">
        <span className="text-ref font-mono">{publicRef}</span>
        {priority && <PriorityBadge priority={priority} score={priorityScore} />}
        <span>{distinctReporterCount === 1 ? "1 reporter" : `${distinctReporterCount} reporters`}</span>
        <span>{ageLabel}</span>
        {landmark && <span>{landmark}</span>}
      </div>
    </Link>
  );
}
