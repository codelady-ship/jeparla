package az.jeparla.auth.dto;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** A logout body is read leniently (#374): whatever it holds, the logout itself goes ahead. */
class LogoutRequestTests {

    private static final String ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

    @Test
    void readsThePushEndpoint() {
        assertThat(LogoutRequest.pushEndpointOf("{\"pushEndpoint\": \" " + ENDPOINT + " \"}")).isEqualTo(ENDPOINT);
        assertThat(LogoutRequest.pushEndpointOf("{\"pushEndpoint\": \"" + ENDPOINT + "\", \"other\": 1}"))
                .isEqualTo(ENDPOINT);
    }

    @Test
    void anInvalidBodyNamesNoEndpointAndNeverThrows() {
        String longest = "https://p.example/" + "x".repeat(LogoutRequest.MAX_ENDPOINT - 18);
        assertThat(LogoutRequest.pushEndpointOf("{\"pushEndpoint\": \"" + longest + "\"}")).isEqualTo(longest);
        assertThat(LogoutRequest.pushEndpointOf("{\"pushEndpoint\": \"" + longest + "x\"}")).isNull();
        assertThat(LogoutRequest.pushEndpointOf("x".repeat(10_000))).isNull();
        for (String body : new String[] {null, "", "  ", "{not json", "[1,2]", "null", "42", "\"text\"",
                "{\"pushEndpoint\": 42}", "{\"pushEndpoint\": null}", "{\"pushEndpoint\": \"  \"}",
                "{\"pushEndpoint\": {\"a\": 1}}", "{}"}) {
            assertThat(LogoutRequest.pushEndpointOf(body)).as(String.valueOf(body)).isNull();
        }
    }
}
