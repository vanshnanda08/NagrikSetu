package com.civictrack.moderation.dto;

import jakarta.validation.constraints.Size;

/** Carries the optional note for a supervisor's review action. */
public record NoteRequest(@Size(max = 500) String note) {
}
