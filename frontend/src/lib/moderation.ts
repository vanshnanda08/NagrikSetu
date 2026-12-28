import type { QueryClient } from "@tanstack/react-query";

/** Statuses in which a complaint's grouping, ward or category may still be changed (mirrors ModerationService). */
const MOVABLE = ["NEW", "ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "REOPENED"];
export const isMovable = (status: string) => MOVABLE.includes(status);

/**
 * Why the clustering engine asked a person to look, in words a supervisor can
 * act on (blueprint 3.17: "each labelled with its cause"). The keys are the
 * review_reason values ClusteringService writes.
 */
export const REVIEW_CAUSE: Record<string, { title: string; explain: string }> = {
  LOW_CONF_MERGE: {
    title: "Merged, but only just",
    explain:
      "A new report was a little far from the others but was added anyway. Check that it is the same problem.",
  },
  LOW_CONF_SPLIT: {
    title: "Kept apart to be safe",
    explain:
      "A new report was close to another one, but this kind of problem can be dangerous, so it was kept separate. Merge them if they are the same.",
  },
  EXTENT_CAP: {
    title: "Too spread out to join",
    explain:
      "Adding this report would have covered too large an area, so it became a new complaint. Damage along a road can cause this. Merge them if it is one problem.",
  },
  PROFANITY: {
    title: "Description needs review",
    explain: "The description contains language the abuse screen flagged. Redact only if public display would be harmful; the original evidence is retained.",
  },
  REUSED_REPORT_PHOTO: {
    title: "Photo may have been reused",
    explain: "The perceptual photo hash matches earlier evidence. Check the photographs before confirming the report.",
  },
  CAPTURE_TIME_GAP: {
    title: "Photo may be old",
    explain: "The photo capture time is far from the submission time. This is a soft warning, not proof of misuse.",
  },
  REUSED_PROOF_PHOTO: {
    title: "Resolution proof may have been reused",
    explain: "This proof photo hash appeared on another claimed fix. Check both fixes before accepting this evidence.",
  },
};

export function reviewCause(reason: string | null) {
  return (reason && REVIEW_CAUSE[reason]) || { title: "Flagged for review", explain: "A person needs to check how these reports were grouped." };
}

/**
 * DD-057, for moderation: a split or merge changes report counts, centroids,
 * statuses and the overdue figure, so it invalidates every view those appear
 * in -- not only the screen the supervisor is on.
 */
export function invalidateAfterModeration(qc: QueryClient) {
  for (const key of [["supervisor"], ["issue"], ["issues"], ["bbox"], ["dashboard"], ["staff"]]) {
    void qc.invalidateQueries({
      queryKey: key,
      // Not the previews. A preview describes a selection that the action
      // just consumed -- refetching a merge preview for an issue that is now
      // merged away is a 409, and a split preview for reports that have moved
      // is another. The browser walk caught both as console errors.
      predicate: (q) => !String(q.queryKey[1] ?? "").endsWith("-preview"),
    });
  }
}
