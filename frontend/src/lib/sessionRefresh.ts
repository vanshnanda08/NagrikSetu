import { ApiError } from "./api";

/**
 * What an answer from /api/auth/refresh means.
 *
 * "Nobody is signed in" and "the server could not say" must stay separate.
 * Treating an outage as a sign-out told people their session had ended while
 * the cookie that proves otherwise was still valid.
 */
export async function readRefresh<T>(res: Response): Promise<T | null> {
  if (res.ok && res.status !== 204) return (await res.json()) as T;
  // No cookie, an expired session, or a refused origin: signed out.
  if (res.status === 204 || res.status === 401 || res.status === 403) return null;
  throw new ApiError(res.status, await res.json().catch(() => null));
}
