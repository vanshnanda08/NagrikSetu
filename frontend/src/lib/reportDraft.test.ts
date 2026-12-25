import { describe, expect, it } from "vitest";
import type { CompressedImage } from "./compressImage";
import { awayLabel, distanceM, EMPTY_REPORT, isDraft, placeCheck, savedPlace, withoutBlankDraft, type ComposedReport } from "./reportDraft";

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
