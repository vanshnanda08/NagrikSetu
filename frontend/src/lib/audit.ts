import { ISSUE_STATUSES, statusWord } from "./status";
import type { AuditEntry } from "./types";

const MODERATION: Record<string, string> = {
  CONFIRM: "Grouping confirmed",
  SPLIT: "Split into two complaints",
  MERGE: "Merged with another complaint",
  RECATEGORISE: "Category changed",
  REASSIGN_WARD: "Ward changed",
  REDACT: "Description hidden",
};

/** The server's record in the words the staff pages use. An unknown code is shown as it is. */
export function auditAction(entry: Pick<AuditEntry, "kind" | "action" | "fromStatus" | "toStatus">): string {
  if (entry.kind === "MODERATION") return MODERATION[entry.action] ?? entry.action;
  if (entry.kind !== "STATUS") return entry.action;
  const to = ISSUE_STATUSES.find((s) => s === entry.toStatus);
  const from = ISSUE_STATUSES.find((s) => s === entry.fromStatus);
  if (!to) return entry.action;
  return from ? `${statusWord(from, "staff")} → ${statusWord(to, "staff")}` : "Reported";
}
