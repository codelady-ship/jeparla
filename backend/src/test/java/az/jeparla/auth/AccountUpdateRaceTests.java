package az.jeparla.auth;

import static az.jeparla.support.AuthTestClient.from;
import static az.jeparla.support.AuthTestClient.uniqueEmail;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.AuthTestClient;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A request that read the account before a password reset or a block was committed must not undo it. Each test
 * writes the change without committing it, sends the request, and commits once the request waits for the row.
 *
 * <p>The other way round, whatever ends the sessions of an account also ends the one a refresh that is not
 * committed yet is about to start (#406).
 */
@AuthIntegrationTest
class AccountUpdateRaceTests {

    private static final String PASSWORD = "parol123";
    private static final String NEW_PASSWORD = "parol456";
    private static final Pattern TOKEN = Pattern.compile("#token=([A-Za-z0-9_-]{43})");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private TransactionTemplate tx;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private AuthTestClient client;
    private String email;

    @BeforeEach
    void newAccount() throws Exception {
        client = new AuthTestClient(mockMvc);
        email = uniqueEmail();
        assertThat(client.register("Aysel", email, PASSWORD).getStatus()).isEqualTo(201);
        // Only sessions started during the race count below.
        jdbc.update("DELETE FROM refresh_tokens WHERE user_id = (SELECT id FROM users WHERE email = ?)", email);
    }

    @Test
    void aLoginWithTheOldPasswordDoesNotUndoAReset() throws Exception {
        String newHash = passwordEncoder.encode(NEW_PASSWORD);

        int status = duringChange("UPDATE users SET password_hash = ? WHERE email = ?", newHash,
                () -> client.login(email, PASSWORD).getStatus());

        assertThat(status).isEqualTo(401);
        assertThat(column("password_hash")).isEqualTo(newHash);
        assertThat(sessions()).isZero();
    }

    @Test
    void aLoginDoesNotUndoABlock() throws Exception {
        int status = duringChange("UPDATE users SET status = ? WHERE email = ?", "BLOCKED",
                () -> client.login(email, PASSWORD).getStatus());

        assertThat(status).isEqualTo(403);
        assertThat(column("status")).isEqualTo("BLOCKED");
        assertThat(sessions()).isZero();
    }

    @Test
    void anEmailConfirmationDoesNotUndoABlock() throws Exception {
        String json = "{\"token\":\"" + tokenFromLastEmail() + "\"}";

        int status = duringChange("UPDATE users SET status = ? WHERE email = ?", "BLOCKED",
                () -> postJson("/api/v1/auth/email/verify", json));

        assertThat(status).isEqualTo(204);
        assertThat(column("status")).isEqualTo("BLOCKED");
    }

    /** A reset by email link writes the account and then ends the open verification links. */
    @Test
    void anEmailConfirmationDoesNotDeadlockWithAReset() throws Exception {
        String json = "{\"token\":\"" + tokenFromLastEmail() + "\"}";
        String newHash = passwordEncoder.encode(NEW_PASSWORD);

        int status = during(
                () -> jdbc.update("UPDATE users SET password_hash = ? WHERE email = ?", newHash, email),
                () -> postJson("/api/v1/auth/email/verify", json),
                () -> jdbc.update("""
                        UPDATE account_tokens SET used_at = now()
                        WHERE user_id = (SELECT id FROM users WHERE email = ?) AND purpose = 'EMAIL_VERIFICATION'
                        """, email));

        assertThat(status).as("the reset used the link").isEqualTo(400);
        assertThat(column("password_hash")).isEqualTo(newHash);
    }

    @Test
    void aResetEndsTheSessionOfAnOverlappingRefresh() throws Exception {
        String session = newSession();
        assertThat(postJson("/api/v1/auth/password/forgot", "{\"email\":\"" + email + "\"}")).isEqualTo(202);
        String json = "{\"token\":\"" + tokenFromLastEmail() + "\",\"password\":\"" + NEW_PASSWORD + "\"}";

        int status = duringRefresh(session, () -> postJson("/api/v1/auth/password/reset", json));

        assertThat(status).isEqualTo(204);
        assertThat(sessions()).isZero();
    }

    @Test
    void aBlockEndsTheSessionOfAnOverlappingRefresh() throws Exception {
        String session = newSession();
        String adminEmail = uniqueEmail();
        assertThat(client.register("Admin", adminEmail, PASSWORD).getStatus()).isEqualTo(201);
        String adminId = String.valueOf(userId(adminEmail));

        int status = duringRefresh(session, () -> mockMvc.perform(
                post("/api/v1/admin/users/" + userId(email) + "/status")
                        .with(jwt().jwt(token -> token.subject(adminId))
                                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"BLOCKED\",\"reason\":\"Saxta elanlar yerləşdirir.\"}"))
                .andReturn().getResponse().getStatus());

        assertThat(status).isEqualTo(200);
        assertThat(column("status")).isEqualTo("BLOCKED");
        assertThat(sessions()).isZero();
    }

    @Test
    void aLogoutEndsTheSessionOfAnOverlappingRefresh() throws Exception {
        String session = newSession();

        int status = duringRefresh(session, () -> client.logout(session).getStatus());

        assertThat(status).isEqualTo(204);
        assertThat(sessions()).isZero();
    }

    @Test
    void reuseOfAnOldTokenEndsTheSessionOfAnOverlappingRefresh() throws Exception {
        String used = newSession();
        String current = AuthTestClient.refreshCookie(client.refresh(used));

        int status = duringRefresh(current, () -> client.refresh(used).getStatus());

        assertThat(status).isEqualTo(401);
        assertThat(sessions()).isZero();
    }

    /** A deleted account could register the same email again, without the block (#408). */
    @Test
    void aDeletionDoesNotEscapeABlock() throws Exception {
        String token = AuthTestClient.accessToken(client.login(email, PASSWORD));

        int status = duringChange("UPDATE users SET status = ? WHERE email = ?", "BLOCKED",
                () -> deleteAccount(token));

        assertThat(status).isEqualTo(403);
        assertThat(column("status")).isEqualTo("BLOCKED");
    }

    @Test
    void aDeletionWithTheOldPasswordDoesNotOvertakeAReset() throws Exception {
        String token = AuthTestClient.accessToken(client.login(email, PASSWORD));
        String newHash = passwordEncoder.encode(NEW_PASSWORD);

        int status = duringChange("UPDATE users SET password_hash = ? WHERE email = ?", newHash,
                () -> deleteAccount(token));

        assertThat(status).isEqualTo(400);
        assertThat(column("password_hash")).isEqualTo(newHash);
    }

    /** A role change writes user_roles, whose new row needs the account; the deletion locks the account first. */
    @Test
    void aDeletionDoesNotDeadlockWithARoleChange() throws Exception {
        String token = AuthTestClient.accessToken(client.login(email, PASSWORD));
        long id = userId(email);

        int status = during(() -> jdbc.update("DELETE FROM user_roles WHERE user_id = ?", id),
                () -> deleteAccount(token),
                () -> jdbc.update("""
                        INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'MERCHANT'
                        """, id));

        assertThat(status).isEqualTo(204);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users WHERE id = ?", Long.class, id)).isZero();
    }

    // ------------------------------------------------------------------ helpers

    private int deleteAccount(String token) throws Exception {
        return mockMvc.perform(delete("/api/v1/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"" + PASSWORD + "\"}"))
                .andReturn().getResponse().getStatus();
    }

    private String newSession() throws Exception {
        return AuthTestClient.refreshCookie(client.login(email, PASSWORD));
    }

    private int postJson(String path, String json) throws Exception {
        return mockMvc.perform(post(path).with(from(client.ip())).contentType(MediaType.APPLICATION_JSON)
                .content(json)).andReturn().getResponse().getStatus();
    }

    private String tokenFromLastEmail() {
        Matcher link = TOKEN.matcher(jdbc.queryForObject(
                "SELECT body FROM email_outbox WHERE to_address = ? ORDER BY id DESC LIMIT 1", String.class, email));
        assertThat(link.find()).isTrue();
        return link.group(1);
    }

    private long userId(String address) {
        return jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, address);
    }

    private int duringChange(String update, String value, Callable<Integer> request) throws Exception {
        return during(() -> jdbc.update(update, value, email), request, () -> { });
    }

    /** The refresh runs in the transaction of the test, so it is not committed while {@code request} runs. */
    private int duringRefresh(String refreshToken, Callable<Integer> request) throws Exception {
        return during(() -> {
            try {
                assertThat(client.refresh(refreshToken).getStatus()).isEqualTo(200);
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }, request, () -> { });
    }

    /** Runs {@code change}, sends {@code request}, runs {@code rest} once the request waits, and commits. */
    private int during(Runnable change, Callable<Integer> request, Runnable rest) throws Exception {
        CompletableFuture<Integer> answer = tx.execute(status -> {
            change.run();
            CompletableFuture<Integer> running = CompletableFuture.supplyAsync(() -> {
                try {
                    return request.call();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            awaitOneWaiting();
            rest.run();
            return running;
        });
        return answer.get(30, TimeUnit.SECONDS);
    }

    private String column(String name) {
        return jdbc.queryForObject("SELECT " + name + " FROM users WHERE email = ?", String.class, email);
    }

    private long sessions() {
        return jdbc.queryForObject("""
                SELECT count(*) FROM refresh_tokens
                WHERE user_id = (SELECT id FROM users WHERE email = ?) AND revoked_at IS NULL
                """, Long.class, email);
    }

    /** Waits until a database session waits for a lock. */
    private void awaitOneWaiting() {
        for (int i = 0; i < 200; i++) {
            Long waiting = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Long.class);
            if (waiting != null && waiting > 0) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new AssertionError("no session waits for a lock");
    }
}
