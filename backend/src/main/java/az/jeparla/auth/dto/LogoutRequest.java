package az.jeparla.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Optional body of a logout (#374).
 *
 * @param pushEndpoint the push endpoint of this browser, if it is subscribed: the signed-out user's subscription of it
 *                     is removed, so their notices stop appearing in this browser
 */
@Schema(name = "LogoutRequest")
public record LogoutRequest(@Size(max = 1024) String pushEndpoint) {
}
