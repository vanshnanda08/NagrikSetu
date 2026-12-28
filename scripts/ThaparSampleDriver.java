package com.civictrack.seed;

import com.civictrack.clustering.ClusterOutcome;
import com.civictrack.clustering.IngestReportCommand;
import com.civictrack.common.generation.GenerationScope;
import com.civictrack.issue.IssueEngagementService;
import com.civictrack.issue.IssueLifecycleService;
import com.civictrack.issue.IssueReassignmentService;
import com.civictrack.issue.IssueRepository;
import com.civictrack.media.PhotoEvidenceService;
import com.civictrack.moderation.ModerationService;
import com.civictrack.report.ReportSubmissionService;
import com.civictrack.sla.SlaSweepService;
import com.civictrack.user.Actor;
import com.civictrack.user.UserRepository;
import com.civictrack.verification.Verdict;
import com.civictrack.verification.VerificationService;
import com.civictrack.verification.VerificationSweepService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Plays the scenario of thapar_dataset_plan.py through the application's own
 * services, on a clock that starts twelve weeks ago. Compiled and started by
 * "refresh_thapar_dataset.py build", against an empty local database only. It
 * is not part of the backend and never reaches a deployment.
 *
 * <p>The plan holds only what people do. Everything the system does by itself
 * (grouping, priority, deadlines, escalation, the 72 hour timeout, automatic
 * closing, notifications) comes from the real code: the two scheduled sweeps
 * run on every full hour, and on the five-minute mark after a deadline passes.
 *
 * <p>A plan without events only moves the clock over the data already there,
 * which shows what the live scheduler will make of it later.
 */
@Component
@Profile("thapar-sample-driver")
public class ThaparSampleDriver implements CommandLineRunner {
    private static final Duration FIVE_MINUTES = Duration.ofMinutes(5);

    private final Environment env;
    private final ObjectMapper json;
    private final JdbcTemplate jdbc;
    private final ReportSubmissionService submissions;
    private final IssueLifecycleService lifecycle;
    private final IssueReassignmentService reassignment;
    private final IssueRepository issues;
    private final IssueEngagementService engagement;
    private final ModerationService moderation;
    private final VerificationService verification;
    private final SlaSweepService slaSweep;
    private final VerificationSweepService verificationSweep;
    private final PhotoEvidenceService photos;
    private final UserRepository users;

    private final Map<String, UUID> issueIds = new TreeMap<>();
    private final Map<String, String> photoHashes = new HashMap<>();
    private GenerationScope scope;

    public ThaparSampleDriver(Environment env, ObjectMapper json, JdbcTemplate jdbc, ReportSubmissionService submissions,
                              IssueLifecycleService lifecycle, IssueReassignmentService reassignment, IssueRepository issues,
                              IssueEngagementService engagement, ModerationService moderation, VerificationService verification,
                              SlaSweepService slaSweep, VerificationSweepService verificationSweep,
                              PhotoEvidenceService photos, UserRepository users) {
        this.env = env;
        this.json = json;
        this.jdbc = jdbc;
        this.submissions = submissions;
        this.lifecycle = lifecycle;
        this.reassignment = reassignment;
        this.issues = issues;
        this.engagement = engagement;
        this.moderation = moderation;
        this.verification = verification;
        this.slaSweep = slaSweep;
        this.verificationSweep = verificationSweep;
        this.photos = photos;
        this.users = users;
    }

    @Override
    public void run(String... args) throws Exception {
        if (!env.getRequiredProperty("spring.datasource.url").startsWith("jdbc:postgresql://127.0.0.1:")) {
            throw new IllegalStateException("The sample driver runs only against a database on 127.0.0.1");
        }
        JsonNode plan = json.readTree(Path.of(env.getRequiredProperty("sample.plan")).toFile());
        Instant start = Instant.parse(plan.path("start").asText());
        Instant anchor = Instant.parse(plan.path("anchor").asText());
        if (!plan.path("events").isEmpty()) {
            if (count("SELECT count(*) FROM issues") != 0) throw new IllegalStateException("Build in an empty database");
            createReporters(plan.path("reporters"), start);
            // Every photo is fetched and hashed by the code that checks a citizen's upload.
            for (JsonNode event : plan.path("events")) {
                String url = event.path("photo").asText("");
                if (!url.isEmpty() && !photoHashes.containsKey(url)) photoHashes.put(url, photos.verify(url, null));
            }
        }
        try (GenerationScope opened = GenerationScope.dataset(plan.path("version").asText(), plan.path("seed").asLong(), anchor)) {
            scope = opened;
            Instant now = start;
            for (JsonNode event : plan.path("events")) {
                Instant at = Instant.parse(event.path("at").asText());
                if (at.isBefore(now) || at.isAfter(anchor)) throw new IllegalStateException("Event out of order: " + event);
                runSweeps(now, at);
                scope.at(at);
                try {
                    play(event, at);
                } catch (RuntimeException e) {
                    throw new IllegalStateException("The application refused " + event, e);
                }
                now = at;
            }
            runSweeps(now, anchor);
        }
        // People open most messages; the last three days stay unread.
        jdbc.update("UPDATE notifications SET read_at = created_at + interval '3 hours' WHERE read_at IS NULL AND created_at < ?",
                Timestamp.from(anchor.minus(Duration.ofDays(3))));
        Files.writeString(Path.of(env.getRequiredProperty("sample.result")), json.writeValueAsString(issueIds));
    }

    /** What the live scheduler would have done after {@code from} and up to {@code until}. */
    private void runSweeps(Instant from, Instant until) {
        Instant now = from;
        while (true) {
            Instant hour = now.truncatedTo(java.time.temporal.ChronoUnit.HOURS).plus(Duration.ofHours(1));
            Timestamp due = jdbc.queryForObject("""
                    SELECT min(t) FROM (
                        SELECT due_at + make_interval(secs => paused_seconds) AS t FROM issues
                         WHERE status IN ('NEW','ACKNOWLEDGED','ASSIGNED','IN_PROGRESS','REOPENED') AND escalation_level < 4
                        UNION ALL SELECT clock_paused_at + interval '72 hours' FROM issues WHERE status = 'PENDING_VERIFICATION'
                        UNION ALL SELECT resolved_at + interval '7 days' FROM issues WHERE status = 'RESOLVED') d
                    """, Timestamp.class);
            Instant next = hour;
            if (due != null && due.toInstant().isBefore(hour)) {
                long mark = FIVE_MINUTES.toSeconds();
                Instant after = Instant.ofEpochSecond((Math.max(due.toInstant().getEpochSecond(), now.getEpochSecond()) / mark + 1) * mark);
                if (after.isBefore(hour)) next = after;
            }
            if (next.isAfter(until)) return;
            scope.at(next);
            slaSweep.sweep();
            verificationSweep.sweep();
            now = next;
        }
    }

    private void play(JsonNode e, Instant at) {
        String key = e.path("key").asText();
        String note = e.path("note").asText(null);
        if (e.path("do").asText().equals("REPORT")) {
            report(e, key, at);
            return;
        }
        UUID id = issueIds.get(key);
        Actor by = actor(e.path("by").asText());
        switch (e.path("do").asText()) {
            case "SEEN" -> lifecycle.acknowledge(id, by, note);
            case "ASSIGN" -> lifecycle.assign(id, by, actor(e.path("to").asText()).id(), note);
            case "HANDOVER" -> reassignment.reassign(id, by, actor(e.path("to").asText()).id(), note);
            case "START" -> lifecycle.start(id, by, note);
            case "PROOF" -> {
                // The 19 repair photos serve more repairs than that. Only the first
                // use of a photo carries its fingerprint, so that the check for reused
                // proof photos does not flag every other sample for review.
                String url = e.path("photo").asText();
                String hash = issues.existsByResolutionPhotoHash(photoHashes.get(url)) ? null : photoHashes.get(url);
                lifecycle.submitForVerification(id, by, url, hash, note);
            }
            case "VOTE" -> {
                if (!issues.existsReportBy(id, by.id())) throw new IllegalStateException("Only a reporter may vote");
                verification.vote(id, by, Verdict.valueOf(e.path("verdict").asText()), note);
            }
            case "FOLLOW" -> {
                engagement.follow(id, by.id());
                jdbc.update("UPDATE issue_followers SET created_at = ? WHERE issue_id = ? AND user_id = ?", Timestamp.from(at), id, by.id());
            }
            case "MESSAGE" -> engagement.post(id, by, true, note);
            case "CONFIRM" -> moderation.confirm(id, by, note);
            case "MERGE" -> moderation.merge(id, issueIds.get(e.path("source").asText()), by, note, false);
            case "REJECT" -> lifecycle.reject(id, by, note);
            case "CLOSE" -> lifecycle.close(id, by, note);
            default -> throw new IllegalStateException("Unknown action");
        }
    }

    private void report(JsonNode e, String key, Instant at) {
        UUID reporter = e.path("by").isNull() ? null : actor(e.path("by").asText()).id();
        String device = e.path("device").asText();
        String url = e.path("photo").asText();
        ClusterOutcome outcome = submissions.submit(new IngestReportCommand(e.path("category").asText(),
                        e.path("lat").asDouble(), e.path("lng").asDouble(), e.path("accuracy").asDouble(), false,
                        e.path("text").asText(), e.path("address").asText(), e.path("landmark").asText(),
                        url, photoHashes.get(url), null, reporter, device),
                UUID.nameUUIDFromBytes((device + "-submission").getBytes(StandardCharsets.UTF_8)));
        if (!outcome.decision().name().equals(e.path("expect").asText())) {
            throw new IllegalStateException("Grouping decision was " + outcome.decision());
        }
        jdbc.update("UPDATE report_submissions SET created_at = ? WHERE result->>'reportId' = ?", Timestamp.from(at), outcome.reportId().toString());
        UUID known = issueIds.putIfAbsent(key, outcome.issueId());
        if (known != null && !known.equals(outcome.issueId())) throw new IllegalStateException("Report joined another complaint");
        if (known == null) {
            // The one row the live service does not write: the audit list and the
            // complaint history both know how to show it as "Reported".
            jdbc.update("INSERT INTO issue_status_history(issue_id, to_status, actor_role, note, created_at) VALUES (?, 'NEW', 'SYSTEM', ?, ?)",
                    outcome.issueId(), e.path("note").asText(), Timestamp.from(at));
        }
    }

    private void createReporters(JsonNode reporters, Instant start) {
        List<Object[]> rows = new java.util.ArrayList<>();
        reporters.forEach(r -> rows.add(new Object[]{UUID.fromString(r.path("id").asText()), r.path("email").asText(),
                r.path("name").asText(), Timestamp.from(start)}));
        jdbc.batchUpdate("INSERT INTO users(id, email, full_name, role, created_at) VALUES (?, ?, ?, 'CITIZEN', ?)", rows);
    }

    private Actor actor(String email) {
        return users.findById(jdbc.queryForObject("SELECT id FROM users WHERE email = ?", UUID.class, email)).orElseThrow().toActor();
    }

    private int count(String query) {
        return jdbc.queryForObject(query, Integer.class);
    }
}
