package az.jeparla.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Optional body of a logout (#374).
 *
 * @param pushEndpoint the push endpoint of this browser, if it is subscribed: the signed-out user's subscription of it
 *                     is removed, so their notices stop appearing in this browser
 */
@Schema(name = "LogoutRequest")
public record LogoutRequest(@Size(max = MAX_ENDPOINT) String pushEndpoint) {

    /** Longest push endpoint taken; the push subscriptions accept no longer one. */
    public static final int MAX_ENDPOINT = 1024;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /**
     * The push endpoint named by a logout body, or null when there is none or the body is not a valid
     * {@link LogoutRequest} (not JSON, no string {@code pushEndpoint}, blank or longer than {@value #MAX_ENDPOINT}).
     * Never throws: a bad body must not stop the logout itself.
     */
    public static String pushEndpointOf(String body) {
        if (body == null || body.isBlank() || body.length() > 4 * MAX_ENDPOINT) {
            return null;
        }
        try {
            JsonNode endpoint = JSON.readTree(body).path("pushEndpoint");
            if (!endpoint.isString()) {
                return null;
            }
            String value = endpoint.asString().strip();
            return value.isEmpty() || value.length() > MAX_ENDPOINT ? null : value;
        } catch (JacksonException | IllegalArgumentException e) {
            return null;
        }
    }
}
