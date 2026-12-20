package az.jeparla.auth;

import static az.jeparla.support.AuthTestClient.from;
import static az.jeparla.support.AuthTestClient.nextIp;
import static az.jeparla.support.AuthTestClient.refreshCookie;
import static az.jeparla.support.AuthTestClient.uniqueEmail;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.AuthTestClient;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

/**
 * SQL injection against the public auth endpoints (#438): {@code ' OR 1=1 --} and the like are plain text. No
 * payload signs anyone in, fails with a server error or changes the account it aims at.
 */
@AuthIntegrationTest
class AuthInjectionTests {

    private static final String PASSWORD = "parol123";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate jdbc;

    private String victim;
    private Map<String, Object> before;

    @BeforeEach
    void registerVictim() throws Exception {
        victim = uniqueEmail();
        assertThat(client().register("Aysel", victim, PASSWORD).getStatus()).isEqualTo(201);
        before = account();
    }

    @Test
    void loginFieldIsNeverSql() throws Exception {
        for (String login : List.of(
                "' OR 1=1 --",
                "' OR '1'='1",
                "1 OR 1=1",
                victim + "' --",
                victim + "' OR '1'='1",
                victim + "') OR (1=1) --",
                "x@x' UNION SELECT * FROM users --",
                "x@x'; UPDATE users SET status = 'BLOCKED'; --",
                "x@x' OR pg_sleep(5) IS NULL --",
                "%@%")) {
            assertRefused(login, client().login(login, PASSWORD));
        }
        assertVictimUntouched();
    }

    @Test
    void passwordFieldIsNeverSql() throws Exception {
        for (String password : List.of("' OR 1=1 --", "' OR '1'='1", "'; DELETE FROM users; --")) {
            assertRefused(password, client().login(victim, password));
        }
        assertVictimUntouched();
    }

    @Test
    void recoveryTokensAreNeverSql() throws Exception {
        for (String token : List.of("' OR 1=1 --", "' OR '1'='1", "x' UNION SELECT id FROM users --")) {
            assertTokenRefused("/api/v1/auth/password/reset",
                    "{\"token\":\"" + token + "\",\"password\":\"yeniParol456\"}");
            assertTokenRefused("/api/v1/auth/email/verify", "{\"token\":\"" + token + "\"}");
            assertThat(client().refresh(token).getStatus()).as("refresh %s", token).isEqualTo(401);
        }
        assertVictimUntouched();
    }

    @Test
    void aNameWithSqlIsStoredAsText() throws Exception {
        String email = uniqueEmail();
        String name = "Aysel'); DELETE FROM users; --";

        assertThat(client().register(name, email, PASSWORD).getStatus()).isEqualTo(201);

        assertThat(jdbc.queryForObject("SELECT display_name FROM users WHERE email = ?", String.class, email))
                .isEqualTo(name);
        assertVictimUntouched();
    }

    private AuthTestClient client() {
        // A new address each time, so the answers come from the password check and not from the rate limit.
        return new AuthTestClient(mockMvc);
    }

    private void assertTokenRefused(String path, String body) throws Exception {
        MockHttpServletResponse response = mockMvc.perform(post(path).with(from(nextIp()))
                .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
        assertThat(response.getStatus()).as("%s %s", path, body).isBetween(400, 499);
    }

    private static void assertRefused(String payload, MockHttpServletResponse response) throws Exception {
        assertThat(response.getStatus()).as(payload).isEqualTo(401);
        assertThat(refreshCookie(response)).as(payload).isNull();
        assertThat(response.getContentAsString()).as(payload).contains("auth.invalid_credentials")
                .doesNotContain("accessToken").doesNotContainIgnoringCase("syntax");
    }

    private Map<String, Object> account() {
        return jdbc.queryForMap("SELECT id, display_name, email, password_hash, status, email_verified FROM users"
                + " WHERE email = ?", victim);
    }

    private void assertVictimUntouched() throws Exception {
        assertThat(account()).isEqualTo(before);
        assertThat(client().login(victim, PASSWORD).getStatus()).isEqualTo(200);
    }
}
