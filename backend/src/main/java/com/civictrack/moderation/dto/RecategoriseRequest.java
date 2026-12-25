package com.civictrack.moderation.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Carries the new category code and optional note for a supervisor's category
 * correction.
 */
public record RecategoriseRequest(@NotBlank String categoryCode, @Size(max = 500) String note) {
}
