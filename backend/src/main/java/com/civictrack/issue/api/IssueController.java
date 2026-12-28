package com.civictrack.issue.api;

import com.civictrack.issue.IssueAccessGuard;
import com.civictrack.issue.IssueLifecycleService;
import com.civictrack.issue.IssueReassignmentService;
import com.civictrack.issue.dto.AssignRequest;
import com.civictrack.issue.dto.AssignmentDto;
import com.civictrack.issue.dto.ReassignRequest;
import com.civictrack.issue.dto.CloseRequest;
import com.civictrack.issue.dto.IssueDto;
import com.civictrack.issue.dto.RejectRequest;
import com.civictrack.issue.dto.ResolveRequest;
import com.civictrack.issue.dto.TransitionRequest;
import com.civictrack.user.Actor;
import com.civictrack.user.auth.Actors;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/**
 * The lifecycle endpoints, one per verb in the transition table.
 *
 * <p>Both authorisation layers are visible on every method. {@code hasAnyRole}
 * answers "can this kind of user do this kind of thing"; {@code @issueGuard} --
 * the bean in {@link com.civictrack.issue.IssueAccessGuard} -- answers "is this
 * specific user allowed to touch this specific issue". Either alone is
 * insufficient: the first lets Sanitation act on a Roads ticket, and the second
 * would let a citizen who reported an issue acknowledge it.
 *
 * <p>There is no {@code /resolve} endpoint that reaches RESOLVED, and no
 * staff closure endpoint. Administrators can close a nonterminal issue
 * with a reason; settlement still belongs to verification jobs.
 */
@RestController
@RequestMapping("/api/v1/issues")
@RequiredArgsConstructor
public class IssueController {

    private final IssueLifecycleService lifecycle;
    private final IssueReassignmentService reassignments;
    private final IssueAccessGuard access;
    private final com.civictrack.media.PhotoEvidenceService photos;

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('STAFF','SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto get(@PathVariable UUID id) {
        return IssueDto.from(lifecycle.get(id));
    }

    @PostMapping("/{id}/acknowledge")
    @PreAuthorize("hasAnyRole('STAFF','SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto acknowledge(@PathVariable UUID id,
                                @Valid @RequestBody(required = false) TransitionRequest body,
                                @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(lifecycle.acknowledge(id, actor(jwt), noteOf(body)));
    }

    @PostMapping("/{id}/assign")
    @PreAuthorize("hasAnyRole('SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto assign(@PathVariable UUID id,
                           @Valid @RequestBody AssignRequest body,
                           @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(lifecycle.assign(id, actor(jwt), body.assigneeId(), body.note()));
    }

    /** Hands assigned or started work to somebody else. The status does not change. */
    @PostMapping("/{id}/reassign")
    @PreAuthorize("hasAnyRole('SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto reassign(@PathVariable UUID id,
                             @Valid @RequestBody ReassignRequest body,
                             @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(reassignments.reassign(id, actor(jwt), body.assigneeId(), body.reason()));
    }

    /**
     * Whether the caller's department and ward let them work on this complaint. A plain yes or no, so that a screen can
     * leave out tools the server would refuse without sending a request that fails. Every action is still checked.
     */
    @GetMapping("/{id}/access")
    @PreAuthorize("hasAnyRole('STAFF','SUPERVISOR','ADMIN')")
    public java.util.Map<String, Boolean> access(@PathVariable UUID id,
                                                 org.springframework.security.core.Authentication authentication) {
        return java.util.Map.of("canAct", access.canAct(id, authentication));
    }

    /** Who does the work, who it was escalated to and every handover, by name. Staff only. */
    @GetMapping("/{id}/assignment")
    @PreAuthorize("hasAnyRole('STAFF','SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public AssignmentDto assignment(@PathVariable UUID id) {
        return reassignments.assignment(id);
    }

    @PostMapping("/{id}/start")
    @PreAuthorize("hasAnyRole('STAFF','SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto start(@PathVariable UUID id,
                          @Valid @RequestBody(required = false) TransitionRequest body,
                          @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(lifecycle.start(id, actor(jwt), noteOf(body)));
    }

    /**
     * Submits a fix for citizen verification. Named for what it does rather
     * than for what staff would like it to do: it does not resolve anything.
     */
    @PostMapping("/{id}/submit-for-verification")
    @PreAuthorize("hasAnyRole('STAFF','SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto submitForVerification(@PathVariable UUID id,
                                          @Valid @RequestBody ResolveRequest body,
                                          @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(lifecycle.submitForVerification(
                id, actor(jwt), body.proofPhotoUrl(), photos.verify(body.proofPhotoUrl(), body.proofPhotoHash()), body.note()));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize("hasAnyRole('SUPERVISOR','ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto reject(@PathVariable UUID id,
                           @Valid @RequestBody RejectRequest body,
                           @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(lifecycle.reject(id, actor(jwt), body.reason()));
    }

    @PostMapping("/{id}/close")
    @PreAuthorize("hasRole('ADMIN') and @issueGuard.canAct(#id, authentication)")
    public IssueDto close(@PathVariable UUID id, @Valid @RequestBody CloseRequest body,
                          @AuthenticationPrincipal Jwt jwt) {
        return IssueDto.from(lifecycle.close(id, actor(jwt), body.note()));
    }

    private static Actor actor(Jwt jwt) {
        return Actors.from(jwt);
    }

    private static String noteOf(TransitionRequest body) {
        return body == null ? null : body.note();
    }
}
