package com.civictrack.user;

import com.civictrack.IntegrationTestBase;
import com.civictrack.support.MutableClock;
import com.civictrack.user.auth.AuthService;
import com.civictrack.user.auth.InvalidCredentialsException;
import com.civictrack.user.auth.PasswordRecoveryService;
import com.civictrack.user.auth.TokenService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A just-used refresh token works for 10 more seconds, so that reloading a page
 * twice quickly does not sign anybody out. Everything that ends a session must
 * still end it at once, and a later replay must still look like theft.
 */
@AutoConfigureMockMvc
class RefreshGraceIT extends IntegrationTestBase {

    private static final String PASSWORD = "old-password-123";

    @Autowired AuthService auth;
    @Autowired ProfileService profiles;
    @Autowired PasswordRecoveryService recovery;
    @Autowired TokenService tokens;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired MutableClock clock;
    @Autowired MockMvc mvc;

    private AppUser user;
    /** The token the page sent, and the replacement the browser may have thrown away. */
    private String used;
    private String replacement;

    @BeforeEach
    void useATokenOnce() {
        clock.set(Instant.parse("2026-10-24T12:00:00Z"));
        user = auth.register("grace-" + UUID.randomUUID() + "@example.test", null, PASSWORD, "Grace user");
        used = tokens.issue(user).refreshToken();
        replacement = auth.refresh(used).tokens().refreshToken();
    }

    @AfterEach
    void restoreClock() {
        clock.reset();
    }

    @Test
    @DisplayName("a just-used token is accepted for 10 seconds, and nothing is revoked")
    void acceptedInsideTheWindow() {
        clock.advance(Duration.ofSeconds(10));
        String second = auth.refresh(used).tokens().refreshToken();

        assertThat(second).isNotEqualTo(replacement);
        assertThat(auth.refresh(second).tokens().refreshToken()).isNotBlank();
        assertThat(auth.refresh(replacement).tokens().refreshToken()).isNotBlank();
    }

    @Test
    @DisplayName("reuse after 10 seconds is refused and revokes the whole session")
    void replayAfterTheWindowRevokesTheFamily() {
        clock.advance(Duration.ofSeconds(11));

        refused(used);
        refused(replacement);
        assertThat(activeSessions()).isZero();
    }

    @Test
    @DisplayName("using the token again does not extend its 10 seconds")
    void theWindowIsCountedFromTheFirstUse() {
        clock.advance(Duration.ofSeconds(8));
        auth.refresh(used);
        clock.advance(Duration.ofSeconds(8));

        refused(used);
        assertThat(activeSessions()).isZero();
    }

    @Test
    @DisplayName("two reloads at the same moment both stay signed in")
    void simultaneousReloads() {
        String token = tokens.issue(user).refreshToken();
        var one = CompletableFuture.supplyAsync(() -> auth.refresh(token).tokens().refreshToken());
        var two = CompletableFuture.supplyAsync(() -> auth.refresh(token).tokens().refreshToken());

        assertThat(one.join()).isNotEqualTo(two.join());
        assertThat(auth.refresh(one.join()).tokens().refreshToken()).isNotBlank();
        assertThat(auth.refresh(two.join()).tokens().refreshToken()).isNotBlank();
    }

    @Test
    @DisplayName("signing out blocks a just-used token immediately")
    void signOut() {
        auth.logout(replacement);
        refused(used);
        refused(replacement);
    }

    @Test
    @DisplayName("changing the password blocks a just-used token immediately")
    void passwordChange() {
        profiles.changePassword(user.getId(), PASSWORD, "new-password-456");
        refused(used);
        refused(replacement);
    }

    @Test
    @DisplayName("resetting the password blocks a just-used token immediately")
    void passwordReset() {
        recovery.request(user.getEmail());
        String mail = jdbc.queryForObject("SELECT body FROM mail_outbox WHERE recipient = ? ORDER BY id DESC LIMIT 1",
                String.class, user.getEmail());
        recovery.reset(mail.split("#token=")[1].split("\\s")[0], "new-password-456");
        refused(used);
        refused(replacement);
    }

    @Test
    @DisplayName("removing the device blocks its just-used token immediately, and only that device")
    void revokedDevice() throws Exception {
        var other = tokens.issue(user);
        UUID family = jdbc.queryForObject("SELECT family_id FROM refresh_sessions WHERE token_hash = ?", UUID.class,
                com.civictrack.user.auth.TokenDigests.sha256(used));
        mvc.perform(delete("/api/v1/me/security/sessions/{family}", family)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + other.accessToken())).andExpect(status().isOk());

        refused(used);
        refused(replacement);
        assertThat(auth.refresh(other.refreshToken()).tokens().refreshToken()).isNotBlank();
    }

    @Test
    @DisplayName("one revoked token in the session is enough to block the rest")
    void partlyRevokedSession() {
        jdbc.update("UPDATE refresh_sessions SET revoked = true WHERE token_hash = ?",
                com.civictrack.user.auth.TokenDigests.sha256(replacement));
        refused(used);
        assertThat(activeSessions()).isZero();
    }

    @Test
    @DisplayName("a disabled account cannot use the grace period")
    void disabledAccount() {
        jdbc.update("UPDATE users SET active = false WHERE id = ?", user.getId());
        refused(used);
    }

    @Test
    @DisplayName("an expired session cannot use the grace period")
    void expiredSession() {
        jdbc.update("UPDATE refresh_sessions SET expires_at = ? WHERE user_id = ?",
                java.sql.Timestamp.from(clock.instant().minusSeconds(1)), user.getId());
        refused(used);
    }

    private void refused(String token) {
        assertThatThrownBy(() -> auth.refresh(token)).isInstanceOf(InvalidCredentialsException.class);
    }

    private int activeSessions() {
        return jdbc.queryForObject("SELECT count(*) FROM refresh_sessions WHERE user_id = ? AND NOT revoked",
                Integer.class, user.getId());
    }
}
