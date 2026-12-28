package az.jeparla.auth;

import static az.jeparla.support.AuthTestClient.accessToken;
import static az.jeparla.support.AuthTestClient.refreshCookie;
import static az.jeparla.support.AuthTestClient.uniqueEmail;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.AuthTestClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** The signed-in user changes their password (#491): the current one again, then every session ends. */
@AuthIntegrationTest
class PasswordChangeTests {

    private static final String PASSWORD = "parol123";
    private static final String CHANGED = "parol456";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    private AuthTestClient client;

    @BeforeEach
    void newClient() {
        client = new AuthTestClient(mockMvc);
    }

    private ResultActions change(String token, String current, String next) throws Exception {
        return mockMvc.perform(post("/api/v1/auth/me/password").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"" + current + "\", \"newPassword\": \"" + next + "\"}"));
    }

    private String hash(String email) {
        return jdbc.queryForObject("SELECT password_hash FROM users WHERE email = ?", String.class, email);
    }

    @Test
    void theNewPasswordWorksAndEverySessionEnds() throws Exception {
        String email = uniqueEmail();
        MockHttpServletResponse session = client.register("Mağaza Sahibi", email, PASSWORD);
        java.time.Instant before = jdbc.queryForObject(
                "SELECT password_changed_at FROM users WHERE email = ?", java.time.Instant.class, email);

        change(accessToken(session), PASSWORD, CHANGED).andExpect(status().isNoContent());

        assertThat(jdbc.queryForObject("SELECT password_changed_at FROM users WHERE email = ?",
                java.time.Instant.class, email)).isAfterOrEqualTo(before);

        assertThat(client.refresh(refreshCookie(session)).getStatus()).isEqualTo(401);
        assertThat(client.login(email, PASSWORD).getStatus()).isEqualTo(401);
        assertThat(client.login(email, CHANGED).getStatus()).isEqualTo(200);
        String audit = jdbc.queryForObject("""
                SELECT a.details::text FROM audit_logs a JOIN users u ON a.target_id = u.id::text
                WHERE a.action = 'PASSWORD_RESET' AND u.email = ?
                """, String.class, email);
        assertThat(audit).contains("account").doesNotContain(PASSWORD, CHANGED);
        assertThat(notices(email)).as("the owner hears of it (#493)").isOne();
    }

    private long notices(String email) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM email_outbox o JOIN users u ON u.id = o.user_id
                WHERE u.email = ? AND o.subject = 'Jeparla: şifrəniz dəyişdirildi'
                """, Long.class, email);
    }

    /** #493: nothing changed, so nobody is signed out and nothing is announced. */
    @Test
    void theSamePasswordAgainEndsNoSession() throws Exception {
        String email = uniqueEmail();
        MockHttpServletResponse session = client.register("Alıcı", email, PASSWORD);

        change(accessToken(session), PASSWORD, PASSWORD).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("auth.same_password"));

        assertThat(client.refresh(refreshCookie(session)).getStatus()).isEqualTo(200);
        assertThat(notices(email)).isZero();
    }

    @Test
    void aWrongCurrentOrWeakNewPasswordChangesNothing() throws Exception {
        String email = uniqueEmail();
        String token = accessToken(client.register("Alıcı", email, PASSWORD));
        String before = hash(email);

        change(token, "yanlis-parol1", CHANGED).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("auth.wrong_password"));
        change(token, PASSWORD, "qisa1").andExpect(status().isBadRequest());

        assertThat(hash(email)).isEqualTo(before);
    }

    @Test
    void aBlockedAccountWithAnOlderTokenIsRefused() throws Exception {
        String email = uniqueEmail();
        String token = accessToken(client.register("Bloklanan", email, PASSWORD));
        String before = hash(email);
        jdbc.update("UPDATE users SET status = 'BLOCKED' WHERE email = ?", email);

        change(token, PASSWORD, CHANGED).andExpect(status().isForbidden());

        assertThat(hash(email)).isEqualTo(before);
    }

    @Test
    void aGuestIsRefused() throws Exception {
        mockMvc.perform(post("/api/v1/auth/me/password").contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"" + PASSWORD + "\", \"newPassword\": \"" + CHANGED + "\"}"))
                .andExpect(status().isUnauthorized());
    }
}
