import type { DayCount } from "./types";

/**
 * Daily counts as weeks, Monday to Sunday.
 *
 * The server sends 90 days ending today, so the first week may start late and
 * the week that holds today is never finished. Both are marked `partial`: a
 * lower total there is a shorter week, not a fall.
 */
export interface WeekCount extends DayCount {
  /** Last day counted. `day` is the first. */
  end: string;
  partial: false | "so far" | "part week";
}

/** Fewer full weeks with any activity than this cannot show a trend. */
export const MIN_ACTIVE_WEEKS = 4;

export function weekly(days: DayCount[]): WeekCount[] {
  const weeks: (WeekCount & { length: number; monday: string })[] = [];
  for (const d of days) {
    const monday = mondayOf(d.day);
    let week = weeks.at(-1);
    if (week?.monday !== monday) {
      week = { monday, day: d.day, end: d.day, reported: 0, resolved: 0, length: 0, partial: false };
      weeks.push(week);
    }
    week.end = d.day;
    week.reported += d.reported;
    week.resolved += d.resolved;
    week.length++;
  }
  return weeks.map(({ length, day, end, reported, resolved }, n) => ({
    day, end, reported, resolved,
    partial: n === weeks.length - 1 ? "so far" : length < 7 ? "part week" : false,
  }));
}

export function activeWeeks(weeks: WeekCount[]): number {
  return weeks.filter(w => !w.partial && w.reported + w.resolved > 0).length;
}

/** Days arrive as dates in the city's zone already, so this stays in UTC. */
function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}
