package az.jeparla.auth;

import static az.jeparla.support.AuthTestClient.from;
import static az.jeparla.support.AuthTestClient.uniqueEmail;
import static org.assertj.core.api.Assertions.assertThat;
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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A request that read the account before a password reset or a block was committed must not undo it. Each test
 * writes the change without committing it, sends the request, and commits once the request waits for the row.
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
        Matcher link = TOKEN.matcher(jdbc.queryForObject("SELECT body FROM email_outbox WHERE to_address = ?",
                String.class, email));
        assertThat(link.find()).isTrue();
        String json = "{\"token\":\"" + link.group(1) + "\"}";

        int status = duringChange("UPDATE users SET status = ? WHERE email = ?", "BLOCKED",
                () -> mockMvc.perform(post("/api/v1/auth/email/verify").with(from(client.ip()))
                        .contentType(MediaType.APPLICATION_JSON).content(json)).andReturn().getResponse().getStatus());

        assertThat(status).isEqualTo(204);
        assertThat(column("status")).isEqualTo("BLOCKED");
    }

    private int duringChange(String update, String value, Callable<Integer> request) throws Exception {
        CompletableFuture<Integer> answer = tx.execute(status -> {
            jdbc.update(update, value, email);
            CompletableFuture<Integer> running = CompletableFuture.supplyAsync(() -> {
                try {
                    return request.call();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            awaitOneWaiting();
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
