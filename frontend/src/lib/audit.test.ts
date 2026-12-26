import { describe, expect, it } from "vitest";
import { auditAction } from "./audit";

describe("auditAction", () => {
  it("says status changes in words", () => {
    expect(auditAction({ kind: "STATUS", action: "REOPENED → IN_PROGRESS", fromStatus: "REOPENED", toStatus: "IN_PROGRESS" })).toBe("Reopened → In progress");
    expect(auditAction({ kind: "STATUS", action: "NEW report → NEW", fromStatus: null, toStatus: "NEW" })).toBe("Reported");
  });
  it("names moderation actions, and keeps what it does not know", () => {
    expect(auditAction({ kind: "MODERATION", action: "REASSIGN_WARD", fromStatus: null, toStatus: null })).toBe("Ward changed");
    expect(auditAction({ kind: "MODERATION", action: "NEW_KIND", fromStatus: null, toStatus: null })).toBe("NEW_KIND");
    expect(auditAction({ kind: "ESCALATION", action: "Level 2 escalation", fromStatus: null, toStatus: null })).toBe("Level 2 escalation");
  });
});
