import { describe, expect, it } from "vitest";
import { isMovable } from "./moderation";

describe("isMovable mirrors the statuses in which the server moves reports", () => {
  it("is true only while a complaint is open", () => {
    for (const s of ["NEW", "ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "REOPENED"]) expect(isMovable(s), s).toBe(true);
    for (const s of ["PENDING_VERIFICATION", "RESOLVED", "CLOSED", "REJECTED"]) expect(isMovable(s), s).toBe(false);
  });
});
