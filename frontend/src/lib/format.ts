/**
 * Formatting. All of it, in one place.
 *
 * Components take pre-formatted strings wherever a value could be rendered
 * more than one way, so that date policy is not decided independently in nine
 * components. The rules here are the copy rules (blueprint §9) applied to
 * numbers: plain, specific, no filler.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * A coarse duration: "2 days", "4 hours", "35 minutes".
 *
 * Single-unit on purpose. "2 days 4 hours 12 minutes" is more precise and less
 * useful -- nobody reading a queue acts differently at 4 hours than at 4 hours
 * 12 minutes, and the extra units cost column width the row does not have.
 */
export function humaniseMs(ms: number): string {
  if (!Number.isFinite(ms)) return "an unknown time";
  const abs = Math.abs(ms);
  if (abs >= DAY) {
    const d = Math.round(abs / DAY);
    return d === 1 ? "1 day" : `${d} days`;
  }
  if (abs >= HOUR) {
    const h = Math.round(abs / HOUR);
    return h === 1 ? "1 hour" : `${h} hours`;
  }
  const m = Math.max(1, Math.round(abs / MINUTE));
  return m === 1 ? "1 minute" : `${m} minutes`;
}

/** Relative event time, without a report-specific prefix. */
export function timeAgo(isoInstant: string | null | undefined, now: Date = new Date()): string {
  const t = isoInstant ? Date.parse(isoInstant) : NaN;
  if (Number.isNaN(t)) return "at an unknown time";
  return `${humaniseMs(now.getTime() - t)} ago`;
}

/** "Reported 6 days ago". */
export function ageLabel(isoInstant: string | null | undefined, now: Date = new Date()): string {
  return `Reported ${timeAgo(isoInstant, now)}`;
}

/**
 * An absolute date a person can act on: "14 March, 6:00 pm".
 *
 * Asia/Kolkata explicitly. The server speaks UTC and the citizen does not, and
 * leaving it to the runtime's locale means the deadline on a deployed
 * screenshot reads differently from the deadline on the phone that took it.
 */
export function absoluteDateTime(isoInstant: string | null | undefined): string {
  // Guarded, because `Intl` throws RangeError on an invalid date and a
  // formatter has no business taking down the page that called it. This is not
  // hypothetical: the staff work view crashed exactly this way when it was
  // typed against the wrong DTO and `effectiveDeadline` arrived undefined.
  if (!isoInstant || Number.isNaN(Date.parse(isoInstant))) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(new Date(isoInstant));
}

export function absoluteDate(isoInstant: string | null | undefined): string {
  if (!isoInstant || Number.isNaN(Date.parse(isoInstant))) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(isoInstant));
}

/** "3 Dec", or "3 Dec 2025" when it was another year. For places with little room. */
export function shortDate(isoInstant: string, now: Date = new Date()): string {
  if (Number.isNaN(Date.parse(isoInstant))) return "—";
  const year = (d: Date) => new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
  const date = new Date(isoInstant);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", timeZone: "Asia/Kolkata", ...(year(date) === year(now) ? {} : { year: "numeric" }),
  }).format(date);
}

/** Metres, at the precision the measurement actually supports. */
export function metres(m: number | null | undefined): string {
  if (m == null) return "—";
  return m < 10 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`;
}

/** A coordinate pair, for the Ref/mono treatment. */
export function coordinates(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** "4 reporters" / "1 reporter". */
export function reporters(n: number): string {
  return n === 1 ? "1 reporter" : `${n} reporters`;
}

/** Bytes as a size a person on a weak connection can judge: "287 KB". */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The ordinal a citizen reads on the result screen: "4th".
 *
 * The server already sends a complete sentence in `message`, and that sentence
 * is the authority. This exists for the one place the number is set in Display
 * type on its own and the sentence would be too long.
 */
export function ordinal(n: number): string {
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : n % 10 === 1
        ? "st"
        : n % 10 === 2
          ? "nd"
          : n % 10 === 3
            ? "rd"
            : "th";
  return `${n}${suffix}`;
}

/** Hours as the dashboard says them: under two days in hours, otherwise in days. */
export function durationHours(hours: number): string {
  return hours >= 48 ? `${(hours / 24).toFixed(1)} days` : `${hours.toFixed(1)} hours`;
}

/** 0.236 as "24%". Null stays null so a caller can show "not enough data" instead of "0%". */
export function percent(rate: number | null | undefined): string | null {
  return rate === null || rate === undefined ? null : `${Math.round(rate * 100)}%`;
}
