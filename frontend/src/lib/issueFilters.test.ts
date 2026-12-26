import { describe, expect, it } from "vitest";
import { pageOffset, savedMapView } from "./issueFilters";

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
