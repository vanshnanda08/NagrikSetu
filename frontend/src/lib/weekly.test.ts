import { describe, expect, it } from "vitest";
import { activeWeeks, weekly } from "./weekly";

/** `n` days from `start`, one report a day and a repair every second day. */
function days(start: string, n: number) {
  return Array.from({ length: n }, (_, i) => ({
    day: new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), reported: 1, resolved: i % 2,
  }));
}

describe("weekly", () => {
  it("adds up Monday to Sunday", () => {
    // 5 October 2026 is a Monday.
    const w = weekly(days("2026-10-05", 15));
    expect(w.map(x => [x.day, x.end, x.reported])).toEqual([["2026-10-05", "2026-10-11", 7], ["2026-10-12", "2026-10-18", 7], ["2026-10-19", "2026-10-19", 1]]);
    expect(w.map(x => x.partial)).toEqual([false, false, "so far"]);
  });

  it("marks a first week that starts late", () => {
    expect(weekly(days("2026-10-08", 16)).map(x => x.partial)).toEqual(["part week", false, "so far"]);
  });

  it("never calls the present week finished, even on a Sunday", () => {
    expect(weekly(days("2026-10-05", 14)).at(-1)).toMatchObject({ end: "2026-10-18", partial: "so far" });
  });

  it("loses nothing", () => {
    const d = days("2026-09-28", 90);
    expect(weekly(d).reduce((n, w) => n + w.reported, 0)).toBe(90);
    expect(weekly([])).toEqual([]);
  });

  it("counts only full weeks with activity towards a trend", () => {
    const quiet = days("2026-10-05", 30).map((d, i) => (i > 6 && i < 14 ? { ...d, reported: 0, resolved: 0 } : d));
    expect(activeWeeks(weekly(quiet))).toBe(3);
  });
});
