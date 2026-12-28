import { ApiError } from "./api";
import type { CompressedImage } from "./compressImage";

/**
 * The rules for a report draft, kept apart from the screen so they can be tested.
 *
 * A draft starts when the person adds a photo, a category or some text. Opening
 * the form is not a draft: the browser finds a location by itself, and saving
 * that would put a later report in the place where the form was once opened.
 */
export interface ComposedReport {
  submissionId?: string;
  /** An account, null for a guest, or undefined until the draft has either. */
  ownerId?: string | null;
  /** Sent at least once without a clear answer, so the server may already have it. */
  resultUnknown?: boolean;
  categoryCode: string | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  manualPin: boolean;
  description: string;
  landmark: string;
  photo: CompressedImage | null;
  /** Set once the photo has been uploaded, so a retry does not re-upload it. */
  photoUrl: string | null;
}

export const EMPTY_REPORT: ComposedReport = {
  categoryCode: null,
  lat: null,
  lng: null,
  accuracyM: null,
  manualPin: false,
  description: "",
  landmark: "",
  photo: null,
  photoUrl: null,
};

/** Has the person added anything themselves? */
export function isDraft(report: ComposedReport): boolean {
  return Boolean(
    report.photo || report.photoUrl || report.categoryCode || report.description?.trim() || report.landmark?.trim(),
  );
}

/** A blank form keeps nothing. Also clears blank drafts saved by older versions. */
export const withoutBlankDraft = (report: ComposedReport): ComposedReport =>
  isDraft(report) ? report : EMPTY_REPORT;

export interface Place { lat: number; lng: number }

/** Further than this from the saved place, the person has to say which one they mean. */
export const MOVED_M = 100;

/** Metres between two points, by the haversine formula. */
export function distanceM(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export const savedPlace = (report: ComposedReport): Place | null =>
  isDraft(report) && report.lat != null && report.lng != null ? { lat: report.lat, lng: report.lng } : null;

/**
 * Whether a reopened draft may be sent with its saved place.
 *
 * "checking" while the device is still finding itself, "moved" when it is more
 * than 100 m away. A device that cannot say where it is has nothing to compare,
 * so the saved place stands.
 */
export function placeCheck(
  saved: Place | null,
  decided: boolean,
  here: { kind: string } | ({ kind: "ok" } & Place),
): "ok" | "checking" | "moved" {
  if (!saved || decided) return "ok";
  if (here.kind === "locating") return "checking";
  return "lat" in here && distanceM(saved, here) > MOVED_M ? "moved" : "ok";
}

/** "350 m" or "2.6 km". */
export const awayLabel = (m: number): string =>
  m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;

/**
 * Could an earlier attempt have reached the server?
 *
 * Drafts saved before this was recorded only show that they were tried. Those
 * count as unknown, because a wrong "no" would create the same report twice.
 */
export const mayHaveArrived = (report: ComposedReport): boolean =>
  report.resultUnknown ?? report.submissionId !== undefined;

/** The server read the report and said no, so nothing was created. */
export const isClearRefusal = (error: unknown): boolean =>
  error instanceof ApiError && error.problem !== null &&
  error.status >= 400 && error.status < 500 && error.status !== 408;

/** The identity one attempt is sent under. A repeat keeps the one it started with. */
export const attemptIdentity = (report: ComposedReport, userId: string | null) => ({
  submissionId: report.submissionId ?? crypto.randomUUID(),
  ownerId: report.ownerId === undefined ? userId : report.ownerId,
});

/**
 * What to change once it is certain that this attempt created nothing. `before`
 * is the draft as it was before the attempt.
 *
 * A guest's draft goes back to belonging to nobody, so signing in makes it
 * theirs. The exception is a draft whose earlier attempt got no answer: that one
 * may exist already, and sending it under another identity would duplicate it.
 */
export function afterNothingSent(before: ComposedReport, ownerId: string | null): Partial<ComposedReport> {
  if (mayHaveArrived(before)) return { resultUnknown: true };
  return ownerId === null
    ? { resultUnknown: false, submissionId: undefined, ownerId: undefined }
    : { resultUnknown: false };
}
