package com.civictrack.issue;

import com.civictrack.issue.dto.AssignmentDto;
import com.civictrack.issue.policy.Guards;
import com.civictrack.issue.policy.TransitionContext;
import com.civictrack.notification.NotificationService;
import com.civictrack.user.Actor;
import com.civictrack.user.AppUser;
import com.civictrack.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

/**
 * Hands work that has already been assigned to a different person.
 *
 * <p>Not a transition: the status, the deadline and the escalation stay as they
 * are, and only who does the work changes. Both people and the reason go to
 * {@code issue_reassignments}, which only staff can read, and not to the status
 * history, whose notes are public.
 */
@Service
@RequiredArgsConstructor
public class IssueReassignmentService {

    /** Work somebody holds and has not finished. Before this an issue is assigned, not reassigned. */
    private static final Set<IssueStatus> REASSIGNABLE =
            EnumSet.of(IssueStatus.ASSIGNED, IssueStatus.IN_PROGRESS, IssueStatus.REOPENED);

    private final IssueRepository issues;
    private final UserRepository users;
    private final JdbcTemplate jdbc;
    private final NotificationService notifications;
    private final Clock clock;

    @Transactional
    public Issue reassign(UUID issueId, Actor actor, UUID assigneeId, String reason) {
        Instant now = clock.instant();
        // Locked, so two supervisors acting at once each record who really held it.
        Issue issue = issues.findByIdForUpdate(issueId).orElseThrow(() -> new IssueNotFoundException(issueId));
        if (!REASSIGNABLE.contains(issue.getStatus())) {
            throw new ReassignmentRefusedException(
                    "Work can be handed over only while it is assigned, in progress or reopened.");
        }
        UUID from = issue.getAssignedTo();
        if (assigneeId.equals(from)) {
            throw new ReassignmentRefusedException("This person already has the work. Choose somebody else.");
        }
        AppUser to = users.findById(assigneeId).orElse(null);
        // The same rule as a first assignment, and the same answer for "no such
        // user", so that this cannot be used to find out which accounts exist.
        TransitionContext context = TransitionContext.at(now).assignee(assigneeId,
                to == null ? null : to.getDepartmentId(), to == null ? null : to.getWardId(),
                to == null ? null : to.getRole(), to != null && to.isActive()).build();
        if (!Guards.ASSIGNEE_IN_SAME_DEPARTMENT.permits(issue, actor, context)) {
            throw new ReassignmentRefusedException("The work was not handed over: "
                    + Guards.ASSIGNEE_IN_SAME_DEPARTMENT.explanation() + ".");
        }

        issue.setAssignedTo(assigneeId);
        issue.setAssignedAt(now);
        issue.setUpdatedAt(now);
        jdbc.update("""
                INSERT INTO issue_reassignments
                    (issue_id, from_user_id, to_user_id, actor_id, actor_role, reason, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """, issueId, from, assigneeId, actor.id(), actor.role().name(), reason.strip(), Timestamp.from(now));
        notifications.workAssigned(issue, actor.id());
        notifications.workTakenAway(issue, from, actor.id());
        return issue;
    }

    /** The caller has already been checked for access to this issue. */
    @Transactional(readOnly = true)
    public AssignmentDto assignment(UUID issueId) {
        var changes = jdbc.query("""
                SELECT f.full_name AS from_name, t.full_name AS to_name, a.full_name AS by_name, r.reason, r.created_at
                FROM issue_reassignments r
                LEFT JOIN users f ON f.id = r.from_user_id
                JOIN users t ON t.id = r.to_user_id
                JOIN users a ON a.id = r.actor_id
                WHERE r.issue_id = ?
                ORDER BY r.created_at DESC, r.id DESC
                """, (rs, n) -> new AssignmentDto.Change(rs.getString("from_name"), rs.getString("to_name"),
                rs.getString("by_name"), rs.getString("reason"), rs.getTimestamp("created_at").toInstant()), issueId);
        return jdbc.query("""
                SELECT w.full_name AS assignee, s.full_name AS senior
                FROM issues i
                LEFT JOIN users w ON w.id = i.assigned_to
                LEFT JOIN users s ON s.id = i.escalated_to
                WHERE i.id = ?
                """, (rs, n) -> new AssignmentDto(rs.getString("assignee"), rs.getString("senior"), changes), issueId)
                .stream().findFirst().orElseThrow(() -> new IssueNotFoundException(issueId));
    }
}
