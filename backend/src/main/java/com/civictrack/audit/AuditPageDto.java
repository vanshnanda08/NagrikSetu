package com.civictrack.audit;

import java.util.List;

/** Returns a page of audit entries with the total count, page size, and offset. */
public record AuditPageDto(List<AuditEntryDto> items, long total, int limit, int offset) {
}
