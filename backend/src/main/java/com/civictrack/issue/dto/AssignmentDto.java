package com.civictrack.issue.dto;

import java.time.Instant;
import java.util.List;

/** Who is responsible for an issue, now and before, by name. Staff only: nothing public may return it. */
public record AssignmentDto(String assigneeName, String escalatedToName, List<Change> changes) {

    /** One reassignment. {@code from} is null when nobody held the work. */
    public record Change(String from, String to, String by, String reason, Instant createdAt) {
    }
}
