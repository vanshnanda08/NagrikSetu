package com.civictrack.moderation.dto;

import java.util.List;

/** Returns a page of flagged issues with the total count, page size, and offset. */
public record ReviewPageDto(List<ReviewItemDto> items, long total, int limit, int offset) {
}
