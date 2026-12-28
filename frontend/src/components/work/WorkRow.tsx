import Link from "next/link";
import type { ReactNode } from "react";
import { DeadlineCountdown } from "@/components/DeadlineCountdown";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusRule } from "@/components/StatusRule";
import { reporters, timeAgo, absoluteDateTime } from "@/lib/format";
import type { QueueRow } from "@/lib/types";

/**
 * One complaint in a work list: status, title, place, then one line of details.
 * The whole row opens the work beside the list. `lead` is the tick box a
 * supervisor gets; it and any link in `children` stay separate controls.
 */
export function WorkRow({ row, href, selected, lead, children }: {
  row: QueueRow; href: string; selected: boolean; lead?: ReactNode; children?: ReactNode;
}) {
  return (
    <li className="work-row" data-selected={selected}>
      {lead}
      <div className="work-row-body">
        <div className="work-row-top">
          <StatusRule status={row.status} audience="staff" />
          <DeadlineCountdown status={row.status} effectiveDeadline={row.effectiveDeadline} />
        </div>
        <Link href={href} scroll={false} className="work-queue-item" aria-current={selected ? "true" : undefined}>
          {row.categoryName}<span className="sr-only">, {row.publicRef}</span>
        </Link>
        <p className="text-dense">{row.wardName}{row.landmark ? ` · ${row.landmark}` : ""}</p>
        <div className="work-row-details">
          <span className="font-mono">{row.publicRef}</span>
          <PriorityBadge priority={row.priority} score={row.priorityScore} />
          <span>{reporters(row.distinctReporterCount)}</span>
          <time dateTime={row.firstReportedAt} title={absoluteDateTime(row.firstReportedAt)}>added {timeAgo(row.firstReportedAt)}</time>
        </div>
        {children}
      </div>
    </li>
  );
}
