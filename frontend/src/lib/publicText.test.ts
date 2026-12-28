import { describe, expect, it } from "vitest";
import { cleanPhone, crashMessage, groupingDistance, isTicketAddress, looksLikeTicketNumber, nearPlace, uuidOrEmpty } from "./publicText";

describe("public page wording and inputs", () => {
  it("does not say near twice", () => {
    expect(nearPlace("near lib main gate 1")).toBe("near lib main gate 1");
    expect(nearPlace("Near the market")).toBe("Near the market");
    expect(nearPlace("Nearby Road")).toBe("near Nearby Road");
    expect(nearPlace("the library")).toBe("near the library");
  });

  it("refuses text that cannot be a complaint number", () => {
    expect(looksLikeTicketNumber("CT-2026-D000007")).toBe(true);
    expect(looksLikeTicketNumber("ABC/DEF")).toBe(false);
    expect(looksLikeTicketNumber('CT"1')).toBe(false);
  });

  it("accepts a phone number typed with spaces", () => {
    expect(cleanPhone("+91 98765-43210")).toBe("+919876543210");
    expect(cleanPhone("(0175) 239 3021")).toBe("01752393021");
  });

  it("ignores a ward in the address that is not an id", () => {
    expect(uuidOrEmpty("abc")).toBe("");
    expect(uuidOrEmpty(null)).toBe("");
    expect(uuidOrEmpty("3433fa21-4ff9-44c3-a6ef-69f4ccdf50ed")).toBe("3433fa21-4ff9-44c3-a6ef-69f4ccdf50ed");
  });

  it("gives the first report of a complaint no distance from its own middle", () => {
    expect(groupingDistance("NEW_ISSUE", "272 m")).toEqual({ text: "First report", showAllowed: false });
    expect(groupingDistance("SPLIT_LOW_CONF", "40 m").text).toBe("40 m from another complaint of this kind");
    expect(groupingDistance("MERGED", "7 m")).toEqual({ text: "7 m from the middle at the time", showAllowed: true });
  });

  it("knows a ticket number from an id in the address", () => {
    expect(isTicketAddress("CT-2026-000926")).toBe(true);
    expect(isTicketAddress("ct-2026-d000007")).toBe(true);
    expect(isTicketAddress("3433fa21-4ff9-44c3-a6ef-69f4ccdf50ed")).toBe(false);
  });

  it("does not blame the site for a page that failed without a connection", () => {
    expect(crashMessage(false)).toContain("offline");
    expect(crashMessage(true)).toContain("our side");
  });
});
