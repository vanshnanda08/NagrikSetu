/** Small rules about what a public page says, kept apart from the screens so that they can be tested. */

/** People often type "near the gate" as the landmark, so do not add a second "near". */
export function nearPlace(landmark: string): string {
  return /^near\b/i.test(landmark.trim()) ? landmark.trim() : `near ${landmark.trim()}`;
}

/** A complaint number is letters, digits and dashes. Anything else cannot be one, and some characters break the address. */
export function looksLikeTicketNumber(value: string): boolean {
  return /^[A-Za-z0-9-]+$/.test(value);
}

/** Phone numbers are often typed with spaces, dashes or brackets. The server wants the digits and a leading plus. */
export function cleanPhone(value: string): string {
  return value.replace(/[\s().-]/g, "");
}

/** For values from the address bar, where anything can be typed. */
export function uuidOrEmpty(value: string | null): string {
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : "";
}

/**
 * What the grouping page says about a report's distance. For a report that started a complaint of its own, the stored
 * figure is the distance to another complaint (or nothing), never to the middle of its own.
 */
export function groupingDistance(decision: string, distance: string | null): { text: string; showAllowed: boolean } {
  if (decision === "NEW_ISSUE" || distance === null) return { text: "First report", showAllowed: false };
  if (decision.startsWith("SPLIT_")) return { text: `${distance} from another complaint of this kind`, showAllowed: true };
  return { text: `${distance} from the middle at the time`, showAllowed: true };
}

/** A ticket number where the address expects an id, as when somebody types what they were given. */
export function isTicketAddress(value: string): boolean {
  return /^CT-\d{4}-[A-Z]?\d{6}$/i.test(value);
}

/** What the crash screen says. Without a connection, the fault is not the site's. */
export function crashMessage(online: boolean): string {
  return online
    ? "This page failed to load. That is a fault on our side, not something you did."
    : "This page could not load because you are offline. Reconnect, then try again.";
}
