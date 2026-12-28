package com.civictrack.media;

import lombok.RequiredArgsConstructor;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Schedules the check for unlinked Cloudinary photos and uses ShedLock to
 * coordinate the job across backend instances.
 *
 * <p>The default schedule starts this job at 03:30.
 *
 * <p>{@code lockAtMostFor} is generous because this job is bounded by a
 * third-party API over the network, not by local work. The cron is {@code "-"}
 * in the test profile for the same reason every other job is: a background job
 * mutating rows mid-test produces a flake that reads as a concurrency bug.
 */
@Component
@org.springframework.context.annotation.Profile("!seed")
@RequiredArgsConstructor
public class CloudinaryOrphanJob {

    private final CloudinaryOrphanSweep sweep;

    @Scheduled(cron = "${civictrack.cloudinary.cron:0 30 3 * * *}")
    @SchedulerLock(name = "cloudinaryOrphanSweep", lockAtMostFor = "PT30M", lockAtLeastFor = "PT1S")
    public void run() {
        sweep.sweep();
    }
}
