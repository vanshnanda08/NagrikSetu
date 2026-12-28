package com.civictrack.issue;

import com.civictrack.IntegrationTestBase;
import com.civictrack.sla.escalation.EscalationService;
import com.civictrack.support.Fixtures;
import com.civictrack.support.MutableClock;
import com.civictrack.user.AppUser;
import com.civictrack.user.Role;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Handing assigned or started work to somebody else: who may, to whom, and who can read about it. */
@AutoConfigureMockMvc
class IssueReassignmentIT extends IntegrationTestBase {

    private static final String REASON = "First crew member is on leave until Monday";
    private static final String NOTE = "Hole filled and compacted to road level";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private Fixtures fixtures;
    @Autowired private IssueRepository issues;
    @Autowired private IssueLifecycleService lifecycle;
    @Autowired private EscalationService escalations;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MutableClock clock;

    private AppUser boss, first, second, admin;
    private Issue issue;

    @BeforeEach
    void assignedToTheFirstCrewMember() {
        fixtures.clearIssues();
        clock.set(Instant.parse("2026-03-01T09:00:00Z"));
        UUID roads = fixtures.departmentId("ROADS");
        boss = fixtures.user(Role.SUPERVISOR, roads, null);
        first = fixtures.user(Role.STAFF, roads, null);
        second = fixtures.user(Role.STAFF, roads, null);
        admin = fixtures.user(Role.ADMIN, null, null);
        issue = fixtures.issue("POTHOLE", clock.instant(), clock.instant().plusSeconds(3600));
        lifecycle.acknowledge(issue.getId(), boss.toActor(), null);
        lifecycle.assign(issue.getId(), boss.toActor(), first.getId(), null);
    }

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    @Test
    @DisplayName("started work moves to the new person, who can finish it; the first person no longer can")
    void movesStartedWork() throws Exception {
        lifecycle.start(issue.getId(), first.toActor(), null);

        reassign(boss, second, REASON).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.assignedTo").value(second.getId().toString()));

        queue(second).andExpect(jsonPath("$[*].id", hasItem(issue.getId().toString())));
        queue(first).andExpect(jsonPath("$[*].id", not(hasItem(issue.getId().toString()))));
        submitProof(first).andExpect(status().isConflict());
        submitProof(second).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"));
    }

    @Test
    @DisplayName("both people, the reason and who decided are recorded, and staff on the issue can read them")
    void recordsBothPeople() throws Exception {
        reassign(boss, second, "  " + REASON + "  ").andExpect(status().isOk());
        clock.advanceHours(1);
        reassign(admin, first, "Second crew member has no vehicle today").andExpect(status().isOk());

        for (AppUser staff : List.of(first, second, boss, admin)) {
            history(staff).andExpect(status().isOk())
                    .andExpect(jsonPath("$.assigneeName").value(first.getFullName()))
                    .andExpect(jsonPath("$.escalatedToName").value(nullValue()))
                    .andExpect(jsonPath("$.changes.length()").value(2))
                    .andExpect(jsonPath("$.changes[0].by").value(admin.getFullName()))
                    .andExpect(jsonPath("$.changes[1].from").value(first.getFullName()))
                    .andExpect(jsonPath("$.changes[1].to").value(second.getFullName()))
                    .andExpect(jsonPath("$.changes[1].by").value(boss.getFullName()))
                    .andExpect(jsonPath("$.changes[1].reason").value(REASON));
        }
    }

    @Test
    @DisplayName("nobody outside the issue can read it, and it never reaches the public pages")
    void staffOnly() throws Exception {
        reassign(boss, second, REASON).andExpect(status().isOk());

        for (AppUser outsider : List.of(fixtures.user(Role.CITIZEN, null, null),
                fixtures.user(Role.STAFF, fixtures.departmentId("WATER"), null),
                fixtures.user(Role.SUPERVISOR, fixtures.departmentId("WATER"), null))) {
            history(outsider).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/v1/issues/{id}/assignment", issue.getId())).andExpect(status().isUnauthorized());
        for (String page : List.of("", "/history", "/reports")) {
            assertThat(mvc.perform(get("/api/v1/public/issues/" + issue.getId() + page)).andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString())
                    .doesNotContain(REASON, first.getFullName(), second.getFullName(), second.getId().toString());
        }
    }

    @Test
    @DisplayName("a reason of at least 20 characters is required, and spaces do not count")
    void reasonIsRequired() throws Exception {
        for (String reason : new String[]{null, "", "on leave", "   on leave                    "}) {
            reassign(boss, second, reason).andExpect(status().isBadRequest());
        }
        unchanged();
    }

    @Test
    @DisplayName("only a supervisor of this issue or an administrator may hand work over")
    void whoMay() throws Exception {
        for (AppUser refused : List.of(first, second, fixtures.user(Role.CITIZEN, null, null),
                fixtures.user(Role.SUPERVISOR, fixtures.departmentId("WATER"), null))) {
            reassign(refused, second, REASON).andExpect(status().isForbidden());
        }
        unchanged();
        AppUser wardOfficer = fixtures.user(Role.SUPERVISOR, null, fixtures.wardId(1));
        reassign(wardOfficer, second, REASON).andExpect(status().isOk());
    }

    @Test
    @DisplayName("the new person must be somebody else who could have been assigned it in the first place")
    void toWhom() throws Exception {
        UUID roads = fixtures.departmentId("ROADS");
        AppUser inactive = fixtures.user(Role.STAFF, roads, null);
        jdbc.update("UPDATE users SET active = false WHERE id = ?", inactive.getId());
        for (AppUser unsuitable : List.of(first, inactive, admin, fixtures.user(Role.CITIZEN, null, null),
                fixtures.user(Role.STAFF, fixtures.departmentId("WATER"), null),
                fixtures.user(Role.STAFF, roads, fixtures.wardId(2)))) {
            reassign(boss, unsuitable, REASON).andExpect(status().isConflict());
        }
        unchanged();
    }

    @Test
    @DisplayName("work that is not yet assigned, or already finished, cannot be handed over")
    void whichStates() throws Exception {
        Issue acknowledged = fixtures.issue("POTHOLE", clock.instant(), clock.instant().plusSeconds(3600));
        lifecycle.acknowledge(acknowledged.getId(), boss.toActor(), null);
        reassign(acknowledged, boss, second, REASON).andExpect(status().isConflict());

        lifecycle.start(issue.getId(), first.toActor(), null);
        submitProof(first).andExpect(status().isOk());
        reassign(boss, second, REASON).andExpect(status().isConflict());
        unchanged();
    }

    @Test
    @DisplayName("handing work over keeps the escalation, the deadline and the senior person")
    void keepsTheEscalation() throws Exception {
        clock.advanceHours(2);
        escalations.escalateOne(issue.getId(), clock.instant());
        Issue late = reload();
        assertThat(late.getAssignedTo()).isEqualTo(first.getId());

        reassign(boss, second, REASON).andExpect(status().isOk())
                .andExpect(jsonPath("$.escalatedTo").value(late.getEscalatedTo().toString()))
                .andExpect(jsonPath("$.escalationLevel").value(1));
        assertThat(reload().getDueAt()).isEqualTo(late.getDueAt());
        history(boss).andExpect(jsonPath("$.escalatedToName").value(jdbc.queryForObject(
                "SELECT full_name FROM users WHERE id = ?", String.class, late.getEscalatedTo())));
    }

    @Test
    @DisplayName("reopened work is started by the person who has it, not by a colleague")
    void reopenedWorkStaysWithItsOwner() throws Exception {
        reopen();
        send(issue, second, "start", Map.of()).andExpect(status().isConflict());
        assertThat(reload().getStatus()).isEqualTo(IssueStatus.REOPENED);
        send(issue, first, "start", Map.of()).andExpect(status().isOk());
        submitProof(first).andExpect(status().isOk());
    }

    @Test
    @DisplayName("a colleague can start reopened work once it is handed to them, and a supervisor always can")
    void reopenedWorkCanBeHandedOver() throws Exception {
        reopen();
        reassign(boss, second, REASON).andExpect(status().isOk());
        send(issue, first, "start", Map.of()).andExpect(status().isConflict());
        send(issue, second, "start", Map.of()).andExpect(status().isOk());

        reopen();
        send(issue, boss, "start", Map.of()).andExpect(status().isOk());
    }

    @Test
    @DisplayName("both people are told about a handover, and the new one about a first assignment")
    void tellsTheNewPerson() throws Exception {
        assertThat(told()).containsExactly(first.getId());
        reassign(boss, second, REASON).andExpect(status().isOk());
        assertThat(told()).containsExactly(first.getId(), second.getId());
        assertThat(handedOver()).containsExactly(first.getId());
        assertThat(jdbc.queryForList("SELECT title || body FROM notifications WHERE type = 'WORK_ASSIGNED'", String.class))
                .allSatisfy(text -> assertThat(text).contains(issue.getPublicRef()).doesNotContain(REASON));

        // A refused handover, and work a supervisor gives to themselves, tell nobody.
        reassign(boss, second, REASON).andExpect(status().isConflict());
        reassign(boss, boss, "I will do this one myself today").andExpect(status().isOk());
        assertThat(told()).hasSize(2);
        // The person it was taken from still hears about it.
        assertThat(handedOver()).containsExactly(first.getId(), second.getId());
    }

    private List<UUID> told() {
        return jdbc.queryForList("SELECT user_id FROM notifications WHERE type = 'WORK_ASSIGNED'"
                + " AND title LIKE 'Assigned to you:%' ORDER BY id", UUID.class);
    }

    private List<UUID> handedOver() {
        return jdbc.queryForList("SELECT user_id FROM notifications WHERE type = 'WORK_ASSIGNED'"
                + " AND title LIKE 'Handed over:%' ORDER BY id", UUID.class);
    }

    private void reopen() {
        Issue current = reload();
        current.setStatus(IssueStatus.REOPENED);
        issues.saveAndFlush(current);
    }

    private void unchanged() {
        assertThat(reload().getAssignedTo()).isEqualTo(first.getId());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM issue_reassignments", Integer.class)).isZero();
    }

    private Issue reload() {
        return issues.findById(issue.getId()).orElseThrow();
    }

    private ResultActions reassign(AppUser who, AppUser to, String reason) throws Exception {
        return reassign(issue, who, to, reason);
    }

    private ResultActions reassign(Issue which, AppUser who, AppUser to, String reason) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("assigneeId", to.getId());
        body.put("reason", reason);
        return send(which, who, "reassign", body);
    }

    private ResultActions submitProof(AppUser who) throws Exception {
        return send(issue, who, "submit-for-verification",
                Map.of("proofPhotoUrl", "https://example.test/after.jpg", "note", NOTE));
    }

    private ResultActions send(Issue which, AppUser who, String action, Object body) throws Exception {
        return mvc.perform(post("/api/v1/issues/{id}/" + action, which.getId())
                .header(HttpHeaders.AUTHORIZATION, fixtures.bearer(who))
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }

    private ResultActions history(AppUser who) throws Exception {
        return mvc.perform(get("/api/v1/issues/{id}/assignment", issue.getId())
                .header(HttpHeaders.AUTHORIZATION, fixtures.bearer(who)));
    }

    private ResultActions queue(AppUser who) throws Exception {
        return mvc.perform(get("/api/v1/staff/queue?tab=mine").header(HttpHeaders.AUTHORIZATION, fixtures.bearer(who)))
                .andExpect(status().isOk());
    }
}
