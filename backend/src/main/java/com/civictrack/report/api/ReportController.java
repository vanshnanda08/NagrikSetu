package com.civictrack.report.api;

import com.civictrack.clustering.ClusterOutcome;
import com.civictrack.department.Department;
import com.civictrack.department.DepartmentRepository;
import com.civictrack.issue.Issue;
import com.civictrack.issue.IssueRepository;
import com.civictrack.report.dto.ClusterResultDto;
import com.civictrack.report.dto.IngestReportRequest;
import com.civictrack.user.Actor;
import com.civictrack.user.Role;
import com.civictrack.user.auth.Actors;
import com.civictrack.ward.Ward;
import com.civictrack.ward.WardRepository;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.Optional;
import java.util.UUID;

/**
 * Receives report submissions, verifies the hosted photo, and returns a tracking receipt.
 *
 * <p>Accepts JSON carrying an already-hosted {@code photoUrl}. The browser
 * uploads directly to Cloudinary; this controller verifies the evidence before
 * opening the submission transaction and its spatial advisory lock.
 *
 * <p><b>Reporting stays open to anonymous submission (DD-017).</b> A civic
 * platform that demands registration before somebody can report a pothole
 * collects fewer potholes, and it collects them disproportionately from people
 * already inclined to trust the municipality -- which is the opposite of the
 * population the accountability argument is about. So this path is
 * {@code permitAll}, and identity is <em>attached when present</em> rather than
 * demanded: a caller who does hold a token gets their reports linked to their
 * account, which is what makes them eligible to verify a fix later.
 *
 * <p>The reporter id comes from the validated token and never from the request
 * body. That property predates authentication -- {@code toCommand} has taken it
 * as a parameter since phase 2 -- specifically so that adding auth could not
 * turn into a client-supplied field.
 */
@RestController
@RequestMapping("/api/v1/reports")
@RequiredArgsConstructor
public class ReportController {

    private final com.civictrack.report.ReportSubmissionService submissions;
    private final IssueRepository issues;
    private final WardRepository wards;
    private final DepartmentRepository departments;
    private final com.civictrack.media.PhotoEvidenceService photos;

    @PostMapping
    public ResponseEntity<ClusterResultDto> ingest(@Valid @RequestBody IngestReportRequest request,
                                                   @org.springframework.web.bind.annotation.RequestHeader(value="Idempotency-Key", required=false) UUID submissionId,
                                                   @AuthenticationPrincipal Jwt jwt) {
        UUID reporterId = reporterId(jwt);
        var cmd = request.toCommand(reporterId);
        String hash = photos.verify(cmd.photoUrl(), cmd.photoHash());
        ClusterOutcome outcome = submissions.submit(new com.civictrack.clustering.IngestReportCommand(
                cmd.categoryCode(), cmd.lat(), cmd.lng(), cmd.accuracyM(), cmd.manualPin(),
                cmd.description(), cmd.addressText(), cmd.landmark(), cmd.photoUrl(), hash,
                cmd.photoCapturedAt(), cmd.reporterId(), cmd.deviceId()), submissionId);

        // 201 with a Location header pointing at the issue, not the report: the
        // issue is the thing the citizen will come back to look at.
        return ResponseEntity
                .created(UriComponentsBuilder.fromPath("/api/v1/issues/{id}")
                        .buildAndExpand(outcome.issueId()).toUri())
                .body(labelled(outcome));
    }

    /**
     * Adds the three display names the result screen prints -- priority band,
     * ward, department -- reading them after the ingest transaction has
     * committed.
     *
     * <p>Deliberately outside that transaction. It holds an advisory lock on
     * the report's cell and row locks on the candidate issues, and it
     * serialises every simultaneous report of the same defect, which is the
     * exact contention the clustering design exists to manage. Lengthening
     * that critical section with three joins so a screen can print "Roads"
     * instead of a UUID is a bad trade, and it is why these names are not on
     * {@link ClusterOutcome}.
     *
     * <p>The whole lookup degrades to nulls rather than failing the request.
     * By the time this runs the citizen's report is durably committed and the
     * ticket exists; throwing away a successful submission because a label
     * could not be read would be the worst possible response to a minor
     * failure.
     */
    private ClusterResultDto labelled(ClusterOutcome outcome) {
        Issue issue = issues.findById(outcome.issueId()).orElse(null);
        if (issue == null) {
            return ClusterResultDto.from(outcome, null, null, null);
        }
        return ClusterResultDto.from(outcome,
                issue.getPriority().name(),
                wards.findById(issue.getWardId()).map(Ward::getName).orElse(null),
                Optional.ofNullable(issue.getDepartmentId())
                        .flatMap(departments::findById)
                        .map(Department::getName)
                        .orElse(null));
    }

    /**
     * The authenticated citizen, or null for an anonymous report.
     *
     * <p>Staff accounts report as themselves too -- a supervisor who spots a
     * broken streetlight on the way to work is a reporter like anybody else,
     * and attributing it to them is more useful than discarding the identity.
     * The one thing that is not done here is inventing an identity for a caller
     * who does not have one.
     */
    private static UUID reporterId(Jwt jwt) {
        Actor actor = Actors.from(jwt);
        return actor == null || actor.role() == Role.SYSTEM ? null : actor.id();
    }
}
