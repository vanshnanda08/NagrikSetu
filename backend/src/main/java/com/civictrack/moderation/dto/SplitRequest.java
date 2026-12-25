package com.civictrack.moderation.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Carries the reports a supervisor wants to move to a new issue and an optional
 * note.
 */
public record SplitRequest(@NotEmpty List<UUID> reportIds, @Size(max = 500) String note) {
}
