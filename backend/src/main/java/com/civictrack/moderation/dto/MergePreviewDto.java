package com.civictrack.moderation.dto;

import com.civictrack.moderation.ModerationService;
import com.fasterxml.jackson.annotation.JsonUnwrapped;

/**
 * What a merge would produce. {@code tooFar} is true when the merged group
 * would be wider than its category allows; the merge then needs
 * {@code confirmFar}. {@code extentCapM} is that limit.
 */
public record MergePreviewDto(@JsonUnwrapped ClusterGeometryDto merged, double extentCapM, boolean tooFar) {

    public static MergePreviewDto from(ModerationService.MergePlan plan) {
        return new MergePreviewDto(ClusterGeometryDto.from(plan.merged()), plan.extentCapM(), plan.tooFar());
    }
}
