import { describe, expect, it } from "vitest";
import { pageOffset, savedMapView, viewOf } from "./issueFilters";

const home = { lat: 30.34, lng: 76.37, zoom: 14 };
const view = (query: string) => savedMapView(new URLSearchParams(query), home);

describe("pageOffset", () => {
  it("accepts only a position that can exist", () => {
    expect(["50", "0", "-25", "abc", "2.5", null].map(pageOffset)).toEqual([50, 0, 0, 0, 0, 0]);
  });
});

describe("savedMapView", () => {
  it("reopens the middle of the saved area", () => {
    expect(view("c=30,76,31,77&z=12")).toEqual({ lat: 30.5, lng: 76.5, zoom: 12 });
  });
  it("falls back when the address is incomplete or not a place", () => {
    for (const query of ["", "c=30,76,31", "c=a,b,c,d", "c=300,76,31,77", ","]) expect(view(query)).toEqual(home);
    expect(view("c=30,76,31,77&z=99").zoom).toBe(14);
  });
});

describe("viewOf", () => {
  // The part of the world a map of this size shows at a zoom, in degrees.
  const shows = (v: { lat: number; zoom: number }, w: number, h: number) => {
    const perPixel = 360 / (256 * 2 ** v.zoom);
    return { lng: w * perPixel, lat: h * perPixel * Math.cos((v.lat * Math.PI) / 180) };
  };
  const ward = { type: "MultiPolygon", coordinates: [[[[76.286, 30.356], [76.286, 30.416], [76.366, 30.416], [76.366, 30.356], [76.286, 30.356]]]] };

  it("shows the whole ward, as large as it fits", () => {
    for (const [w, h] of [[1100, 300], [366, 560]]) {
      const v = viewOf(ward, w, h)!;
      expect(v.lat).toBeCloseTo(30.386);
      expect(v.lng).toBeCloseTo(76.326);
      const now = shows(v, w, h), closer = shows({ ...v, zoom: v.zoom + 1 }, w, h);
      expect(now.lng >= 0.08 && now.lat >= 0.06).toBe(true);
      expect(closer.lng < 0.08 || closer.lat < 0.06).toBe(true);
    }
  });
  it("gives nothing without an outline", () => {
    for (const boundary of [undefined, null, {}, { coordinates: [] }]) expect(viewOf(boundary, 800, 400)).toBeNull();
  });
});
