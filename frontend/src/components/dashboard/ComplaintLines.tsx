"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { StatusRule } from "@/components/StatusRule";
import type { IssueStatus } from "@/lib/status";

/** Six lines, or four or two where there is less room. The stylesheet hides the rest there. */
export const SHOWN = 6;
const SHOWN_WITH_LESS_ROOM = 4;
const SHOWN_WITH_LEAST_ROOM = 2;

/** Two short lines about one complaint. The whole box opens it. */
export function ComplaintLine({ href, category, place, status, aside, details, audience, onPoint }: {
  href: string; category: string; place: string; status: IssueStatus; aside?: ReactNode; details: ReactNode; audience?: "public" | "staff";
  /** Called when the reader points at or focuses this line, and with false when they leave. */
  onPoint?: (on: boolean) => void;
}) {
  return (
    <li className="complaint-line" onPointerEnter={onPoint && (() => onPoint(true))} onPointerLeave={onPoint && (() => onPoint(false))}
      onFocus={onPoint && (() => onPoint(true))} onBlur={onPoint && (() => onPoint(false))}>
      <p className="complaint-line-title"><Link href={href}>{category}</Link><span>{place}</span></p>
      {aside && <span className="complaint-line-aside">{aside}</span>}
      <div className="complaint-line-details"><StatusRule status={status} audience={audience} />{details}</div>
    </li>
  );
}

/** Complaint lines in one or two columns, with the rest one press away. */
export function ComplaintLines<T>({ items, line, noun, moreLabel }: { items: T[]; line: (item: T) => ReactNode; noun?: string; moreLabel?: string }) {
  const [all, setAll] = useState(false);
  const more = noun && items.length > SHOWN_WITH_LEAST_ROOM;
  return (
    <>
      <ol className="complaint-lines" data-all={all || undefined}>{(all ? items : items.slice(0, SHOWN)).map(line)}</ol>
      {more && (
        <Button type="button" variant="link" className="complaint-lines-more" data-only-short={items.length <= SHOWN || undefined} data-only-shortest={items.length <= SHOWN_WITH_LESS_ROOM || undefined} aria-expanded={all} onClick={() => setAll(a => !a)}>
          {all ? "Show fewer" : moreLabel ?? `Show all ${items.length} ${noun}`}
        </Button>
      )}
    </>
  );
}
