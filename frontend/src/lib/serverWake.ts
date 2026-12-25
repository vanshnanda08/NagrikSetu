import { ApiError } from "./api";

/**
 * Telling a sleeping server apart from a broken one.
 *
 * The free hosting tier stops the API after a quiet spell, and Spring Boot then
 * needs a minute or so to start. During that time a request either hangs or is
 * answered by the host's own error page, which carries no CORS headers, so the
 * browser reports a bare network failure. The first visitor used to see a page
 * of red errors and reasonably concluded that the project did not work.
 *
 * Until the API has answered once in this tab, failures of that kind are
 * retried and WakingNotice says so. After the first answer the ordinary policy
 * applies again: one retry, then a visible error, because from then on a failure
 * is news.
 */
export type WakeState = "idle" | "waking" | "ready" | "unreachable";

/** How long an unanswered first request may take before the page explains it. */
export const SLOW_FIRST_ANSWER_MS = 4_000;

/** Waits between attempts: 95 seconds in all, longer than a normal cold start. */
export const WAKE_DELAYS_MS = [5_000, 10_000, 15_000, 20_000, 20_000, 25_000] as const;

let state: WakeState = "idle";
const listeners = new Set<() => void>();

function set(next: WakeState) {
  if (state === next) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export const wakeState = () => state;

export function subscribeWake(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The API itself answered. A 404 from Spring counts: it is awake. */
export const markAwake = () => set("ready");

/** A first request is slow or failed. Ignored once the API has answered. */
export function markWaking() {
  if (state === "idle") set("waking");
}

/** Only for tests. */
export function resetWake() {
  state = "idle";
  listeners.clear();
}

/**
 * No answer from the API itself. `fetch` throws a TypeError when nothing usable
 * came back; 502, 503, 504 and a 429 with no problem body come from the host in
 * front of it. A 429 WITH a body is our own rate limiter, which must be shown.
 */
export function isUnreachable(error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.problem) return false;
    return [429, 502, 503, 504].includes(error.status);
  }
  return error instanceof TypeError;
}

/** TanStack Query retry rule. `failureCount` is 0 after the first failure. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (state === "ready" || !isUnreachable(error)) return failureCount < 1;
  if (failureCount < WAKE_DELAYS_MS.length) return true;
  set("unreachable");
  return false;
}

export function retryDelay(failureCount: number, error: unknown): number {
  if (state === "ready" || !isUnreachable(error)) return 1_000;
  return WAKE_DELAYS_MS[Math.min(failureCount, WAKE_DELAYS_MS.length - 1)];
}
