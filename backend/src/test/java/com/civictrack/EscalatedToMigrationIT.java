package com.civictrack;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** V12 on a database where the old rule had already taken jobs away from the crew. */
class EscalatedToMigrationIT extends IntegrationTestBase {

    @Autowired private JdbcTemplate admin;
    private JdbcTemplate jdbc;

    @Test
    @DisplayName("V12 gives escalated jobs back to the crew and keeps the senior person beside them")
    void separatesTheCrewFromTheSeniorPerson() {
        String database = "escalated_to_upgrade_test";
        admin.execute("CREATE DATABASE " + database);
        try {
            var source = new DriverManagerDataSource("jdbc:postgresql://" + POSTGRES.getHost() + ":"
                    + POSTGRES.getMappedPort(5432) + "/" + database, POSTGRES.getUsername(), POSTGRES.getPassword());
            jdbc = new JdbcTemplate(source);
            Flyway.configure().dataSource(source).target("11").load().migrate();
            UUID crew = user("crew"), head = user("head"), parent = user("parent");

            UUID working = issue("WORKING", parent, "10:00");
            event(working, 1, crew, head, "11:00");
            event(working, 2, head, parent, "12:00");

            UUID neverAssigned = issue("NEVER", head, null);
            event(neverAssigned, 1, null, head, "11:00");

            UUID assignedBetween = issue("BETWEEN", parent, "11:30");
            event(assignedBetween, 1, null, head, "11:00");
            event(assignedBetween, 2, crew, parent, "12:00");

            UUID assignedAfter = issue("AFTER", crew, "13:00");
            event(assignedAfter, 1, null, head, "11:00");

            UUID unstaffedRung = issue("UNSTAFFED", head, "10:00");
            event(unstaffedRung, 1, crew, head, "11:00");
            event(unstaffedRung, 2, head, null, "12:00");

            UUID untouched = issue("UNTOUCHED", crew, "10:00");

            var flyway = Flyway.configure().dataSource(source).target("12").load();
            assertThat(flyway.migrate().migrationsExecuted).isEqualTo(1);
            flyway.validate();

            expect(working, crew, parent);
            expect(neverAssigned, null, head);
            expect(assignedBetween, crew, parent);
            expect(assignedAfter, crew, head);
            expect(unstaffedRung, crew, head);
            expect(untouched, crew, null);
        } finally {
            admin.execute("DROP DATABASE " + database);
        }
    }

    private void expect(UUID issue, UUID assignedTo, UUID escalatedTo) {
        var row = jdbc.queryForMap("SELECT public_ref, assigned_to, escalated_to FROM issues WHERE id = ?", issue);
        assertThat(row.get("assigned_to")).as(row.get("public_ref") + " crew").isEqualTo(assignedTo);
        assertThat(row.get("escalated_to")).as(row.get("public_ref") + " senior person").isEqualTo(escalatedTo);
    }

    private UUID user(String name) {
        return jdbc.queryForObject("""
                INSERT INTO users (email, full_name, role) VALUES (?, ?, 'STAFF') RETURNING id
                """, UUID.class, name + "@example.test", name);
    }

    private UUID issue(String ref, UUID assignedTo, String assignedAt) {
        return jdbc.queryForObject("""
                INSERT INTO issues (public_ref, category_code, ward_id, centroid, sum_w, sum_wx, sum_wy, due_at,
                                    assigned_to, assigned_at)
                SELECT ?, 'POTHOLE', id, ST_SetSRID(ST_MakePoint(76.365, 30.355), 4326), 1, 76.365, 30.355, now(),
                       ?, CAST(? AS timestamptz)
                FROM wards WHERE ward_number = 1 RETURNING id
                """, UUID.class, ref, assignedTo, at(assignedAt));
    }

    private void event(UUID issue, int level, UUID from, UUID to, String time) {
        jdbc.update("""
                INSERT INTO escalation_events (issue_id, level, from_user_id, to_user_id, reason, created_at)
                VALUES (?, ?, ?, ?, 'SLA_BREACH', CAST(? AS timestamptz))
                """, issue, level, from, to, at(time));
    }

    private static String at(String time) {
        return time == null ? null : "2026-03-01T" + time + ":00Z";
    }
}
