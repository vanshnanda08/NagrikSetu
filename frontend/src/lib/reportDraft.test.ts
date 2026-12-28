import { describe, expect, it } from "vitest";
import type { CompressedImage } from "./compressImage";
import { ApiError } from "./api";
import {
  afterNothingSent, attemptIdentity, awayLabel, distanceM, EMPTY_REPORT, isClearRefusal, isDraft, mayHaveArrived,
  placeCheck, savedPlace, withoutBlankDraft, type ComposedReport,
} from "./reportDraft";

const here = { lat: 30.329, lng: 76.3725 };
const located: ComposedReport = { ...EMPTY_REPORT, ...here, accuracyM: 8 };
const photo = { bytes: 1 } as CompressedImage;

describe("when a draft starts (H1)", () => {
  it("does not count a location, a pin or blank text", () => {
    expect(isDraft(EMPTY_REPORT)).toBe(false);
    expect(isDraft(located)).toBe(false);
    expect(isDraft({ ...located, manualPin: true })).toBe(false);
    expect(isDraft({ ...located, description: "  ", landmark: "\n" })).toBe(false);
  });
  it.each<[string, Partial<ComposedReport>]>([
    ["a photo", { photo }], ["an uploaded photo", { photoUrl: "https://example.test/a.jpg" }],
    ["a category", { categoryCode: "POTHOLE" }], ["a description", { description: "Deep hole" }], ["a landmark", { landmark: "Bus stop" }],
  ])("starts with %s", (_, added) => {
    const draft = { ...located, ...added };
    expect(isDraft(draft)).toBe(true);
    expect(withoutBlankDraft(draft)).toBe(draft);
  });
  it("drops the location from a blank draft an older version left on the device", () => {
    expect(withoutBlankDraft(located)).toEqual(EMPTY_REPORT);
    expect(savedPlace(located)).toBeNull();
  });
});

describe("who a draft belongs to (H2)", () => {
  it("has no owner while the form is blank, including blank drafts already saved", () => {
    expect(withoutBlankDraft({ ...located, ownerId: "citizen-a" })).not.toHaveProperty("ownerId");
  });
  it("keeps its owner once there is something in it", () => {
    expect(withoutBlankDraft({ ...located, categoryCode: "POTHOLE", ownerId: "citizen-a" }).ownerId).toBe("citizen-a");
  });
});

describe("reopening a real draft somewhere else (H1)", () => {
  const saved = savedPlace({ ...located, categoryCode: "POTHOLE" });
  const north = (metres: number) => ({ kind: "ok" as const, lat: here.lat + metres / 111_195, lng: here.lng });

  it("measures distance", () => {
    expect(distanceM(here, here)).toBe(0);
    expect(distanceM(here, north(100))).toBeCloseTo(100, 0);
    expect(distanceM(here, { lat: 30.317, lng: 76.396 })).toBeGreaterThan(2_500);
  });
  it("asks only when the device is more than 100 m away", () => {
    expect(placeCheck(saved, false, north(99))).toBe("ok");
    expect(placeCheck(saved, false, north(101))).toBe("moved");
  });
  it("waits for the device before saying the saved place is right", () => {
    expect(placeCheck(saved, false, { kind: "locating" })).toBe("checking");
  });
  it("keeps the saved place when the device cannot tell", () => {
    for (const kind of ["denied", "unavailable", "too-imprecise"]) expect(placeCheck(saved, false, { kind })).toBe("ok");
  });
  it("does not ask again once decided, or when nothing was saved", () => {
    expect(placeCheck(saved, true, north(500))).toBe("ok");
    expect(placeCheck(null, false, north(500))).toBe("ok");
    expect(placeCheck(null, false, { kind: "locating" })).toBe("ok");
  });
  it("words the distance", () => {
    expect(awayLabel(350.4)).toBe("350 m");
    expect(awayLabel(2_612)).toBe("2.6 km");
  });
});

describe("who a repeated report is sent as (H3)", () => {
  const draft: ComposedReport = { ...located, categoryCode: "POTHOLE" };
  const attempt = (before: ComposedReport, userId: string | null) => {
    const identity = attemptIdentity(before, userId);
    return { identity, during: { ...before, ...identity, resultUnknown: true } };
  };

  it("sends a refused guest report from the account the person then signs in to", () => {
    const first = attempt(draft, null);
    expect(first.identity.ownerId).toBeNull();
    const refused = { ...first.during, ...afterNothingSent(draft, null) };
    const second = attemptIdentity(refused, "citizen-a");
    expect(second.ownerId).toBe("citizen-a");
    expect(second.submissionId).not.toBe(first.identity.submissionId);
  });
  it("keeps the submission ID and the guest identity when the first answer was lost", () => {
    const first = attempt(draft, null);
    expect(attemptIdentity(first.during, "citizen-a")).toEqual(first.identity);
  });
  it("still keeps them if a later attempt is refused, because the first may have arrived", () => {
    const first = attempt(draft, null);
    const refusedLater = { ...first.during, ...afterNothingSent(first.during, null) };
    expect(attemptIdentity(refusedLater, "citizen-a")).toEqual(first.identity);
  });
  it("never moves a signed-in person's draft to somebody else", () => {
    const first = attempt(draft, "citizen-a");
    const refused = { ...first.during, ...afterNothingSent(draft, "citizen-a") };
    expect(attemptIdentity(refused, "citizen-b")).toEqual(first.identity);
  });
  it("treats an attempted draft from an older version as possibly sent", () => {
    expect(mayHaveArrived({ ...draft, submissionId: "old", ownerId: null })).toBe(true);
    expect(mayHaveArrived(draft)).toBe(false);
  });
  it("counts only an explained 4xx as a clear refusal", () => {
    const problem = { status: 422, detail: "Outside the service area." };
    for (const status of [400, 401, 409, 422, 429]) expect(isClearRefusal(new ApiError(status, problem))).toBe(true);
    for (const status of [408, 500, 502, 503, 504]) expect(isClearRefusal(new ApiError(status, problem))).toBe(false);
    expect(isClearRefusal(new ApiError(429, null))).toBe(false);
    expect(isClearRefusal(new TypeError("Failed to fetch"))).toBe(false);
  });
});
