import { describe, expect, it } from "vitest";
import { progressTrack, repairWasReopened } from "./progress";
import type { IssueStatus } from "./status";
import type { PublicHistoryEntry } from "./types";

/** A history from a list of statuses, one day apart, starting from NEW. */
function path(...to: IssueStatus[]): PublicHistoryEntry[] {
  return to.map((toStatus, n) => ({
    fromStatus: n ? to[n - 1] : "NEW", toStatus, actorRole: "SYSTEM",
    note: toStatus === "REJECTED" ? "This is private land." : null, createdAt: `2026-12-${String(n + 2).padStart(2, "0")}T10:00:00Z`,
  }));
}
function track(history: PublicHistoryEntry[], extra: Partial<Parameters<typeof progressTrack>[0]> = {}) {
  const result = progressTrack({
    status: history.at(-1)?.toStatus ?? "NEW", firstReportedAt: "2026-12-01T10:00:00Z",
    resolvedAt: null, resolvedWithoutVerification: false, mergedIntoId: null, ...extra,
  }, history);
  return { ...result, line: result.stops.map(s => `${s.label}: ${s.state}`) };
}
const FULL: IssueStatus[] = ["ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "PENDING_VERIFICATION", "RESOLVED"];

describe("progressTrack", () => {
  it("shows a new complaint as reported, with everything else ahead", () => {
    expect(track([]).line).toEqual(["Reported: current", "Seen: ahead", "Assigned: ahead", "Work under way: ahead", "Citizens check: ahead", "Resolved: ahead"]);
  });

  it("marks finished steps done and the present one current", () => {
    const t = track(path("ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS"));
    expect(t.line).toEqual(["Reported: done", "Seen: done", "Assigned: done", "Work under way: current", "Citizens check: ahead", "Resolved: ahead"]);
    expect(t.stops[1].at).toBe("2026-12-02T10:00:00Z");
    expect(t.stops[4].at).toBeNull();
  });

  it("finishes at Resolved, and adds Closed only when it really was closed", () => {
    expect(track(path(...FULL)).line.at(-1)).toBe("Resolved: done");
    expect(track(path(...FULL, "CLOSED")).line.slice(-2)).toEqual(["Resolved: done", "Closed: ended"]);
  });

  it("does not claim a citizen check that nobody answered", () => {
    const t = track(path(...FULL), { resolvedWithoutVerification: true, resolvedAt: "2026-12-06T10:00:00Z" });
    expect(t.stops[4]).toMatchObject({ state: "unconfirmed", detail: "Nobody replied" });
  });

  it("starts work, checking and resolving again after a reopening", () => {
    const t = track(path("ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "PENDING_VERIFICATION", "REOPENED"));
    expect(t.line).toEqual(["Reported: done", "Seen: done", "Assigned: done", "Reopened: current", "Work under way: ahead", "Citizens check: ahead", "Resolved: ahead"]);
    expect(t.note).toContain("did not fix");
  });

  it("ignores a stale unconfirmed flag from before the reopening", () => {
    const t = track(path(...FULL, "REOPENED", "IN_PROGRESS", "PENDING_VERIFICATION"), { resolvedWithoutVerification: true });
    expect(t.line.slice(3)).toEqual(["Reopened: done", "Work under way: done", "Citizens check: current", "Resolved: ahead"]);
    expect(t.note).toContain("reported again after it was resolved");
  });

  it("dates the second attempt, not the first, and counts reopenings", () => {
    const t = track(path(...FULL, "REOPENED", "IN_PROGRESS", "PENDING_VERIFICATION", "REOPENED", "IN_PROGRESS"));
    expect(t.stops[3].detail).toBe("2 times");
    expect(t.stops[4]).toMatchObject({ state: "current", at: "2026-12-11T10:00:00Z" });
  });

  it("stops where a rejected complaint stopped, and says why", () => {
    const early = track(path("REJECTED"));
    expect(early.line).toEqual(["Reported: done", "Rejected: ended"]);
    expect(early.note).toBe("Why it was rejected: This is private land.");
    expect(track(path("ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "REJECTED")).line.slice(-2)).toEqual(["Work under way: stopped", "Rejected: ended"]);
  });

  it("calls a merge a merge, not a rejection", () => {
    const t = track(path("REJECTED"), { mergedIntoId: "x" });
    expect(t.line).toEqual(["Reported: done", "Joined with another: ended"]);
    expect(t.note).toBeNull();
  });

  it("never shows a complaint closed early as resolved", () => {
    expect(track(path("ACKNOWLEDGED", "CLOSED")).line).toEqual(["Reported: done", "Seen: done", "Closed early: ended"]);
    expect(track(path("ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "PENDING_VERIFICATION", "REOPENED", "CLOSED")).line)
      .toEqual(["Reported: done", "Seen: done", "Assigned: done", "Reopened: done", "Closed early: ended"]);
  });

  it("says when steps were not recorded instead of ticking them", () => {
    const t = track([], { status: "RESOLVED", resolvedAt: "2026-12-09T10:00:00Z" });
    expect(t.line).toEqual(["Reported: done", "Seen: unknown", "Assigned: unknown", "Work under way: unknown", "Citizens check: unknown", "Resolved: done"]);
    expect(t.stops[5].at).toBe("2026-12-09T10:00:00Z");
    expect(track([], { status: "CLOSED", resolvedAt: "2026-12-09T10:00:00Z" }).line.slice(-2)).toEqual(["Resolved: done", "Closed: ended"]);
  });
});

describe("repairWasReopened", () => {
  it("is true only until a new repair is sent", () => {
    expect(repairWasReopened(path(...FULL))).toBe(false);
    expect(repairWasReopened(path(...FULL, "REOPENED", "IN_PROGRESS"))).toBe(true);
    expect(repairWasReopened(path(...FULL, "REOPENED", "IN_PROGRESS", "PENDING_VERIFICATION"))).toBe(false);
  });
});
