package com.civictrack.issue.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** Moving started work to somebody else always records why. Only staff can read the reason. */
public record ReassignRequest(
        @NotNull(message = "assigneeId is required") UUID assigneeId,
        @NotBlank(message = "reason is required")
        @Size(min = 20, max = 2000, message = "reason must be at least 20 characters") String reason) {

    /** Spaces do not count towards the 20 characters. */
    public ReassignRequest {
        reason = reason == null ? null : reason.strip();
    }
}
