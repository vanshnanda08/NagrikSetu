package com.civictrack.seed;

import com.civictrack.IntegrationTestBase;
import com.civictrack.issue.Issue;
import com.civictrack.issue.IssueRepository;
import com.civictrack.sla.escalation.EscalationService;
import com.civictrack.support.Fixtures;
import com.civictrack.support.MutableClock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/** The breach staged for a local presentation must be one the escalation sweep can act on. */
class DemoScenarioBootstrapIT extends IntegrationTestBase {

    @Autowired private EscalationService escalationService;
    @Autowired private IssueRepository issues;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private Fixtures fixtures;
    @Autowired private MutableClock clock;

    private final Instant now = Instant.parse("2026-03-01T09:00:00Z");

    @BeforeEach
    void setUp() {
        fixtures.clearIssues();
        clock.set(now);
    }

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    @Test
    @DisplayName("a complaint that has already escalated is left alone, and the staged one can escalate")
    void stagesAComplaintThatHasNotEscalated() {
        Issue escalated = reportedAt(now.minus(Duration.ofDays(20)));
        escalationService.escalateOne(escalated.getId(), now);
        Issue fresh = reportedAt(now.minus(Duration.ofDays(10)));

        new DemoScenarioBootstrap(jdbc, clock).run(null);

        assertThat(issues.findById(escalated.getId()).orElseThrow().getEscalationLevel()).isEqualTo(1);
        assertThat(issues.findById(fresh.getId()).orElseThrow().getDueAt()).isEqualTo(now.plusSeconds(150));
        escalationService.escalateOne(fresh.getId(), now.plusSeconds(151));
        assertThat(issues.findById(fresh.getId()).orElseThrow().getEscalationLevel()).isEqualTo(1);
    }

    private Issue reportedAt(Instant firstReported) {
        Issue issue = fixtures.breachedIssue("POTHOLE", now);
        jdbc.update("UPDATE issues SET first_reported_at = ? WHERE id = ?",
                java.sql.Timestamp.from(firstReported), issue.getId());
        return issue;
    }
}
