package az.jeparla.push.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * A browser's push subscription (#365), as {@code PushSubscription.toJSON()} gives it.
 *
 * @param endpoint the push service URL of this browser (https, a known push service)
 * @param keys     the browser's public key and auth secret, base64url
 */
@Schema(name = "PushSubscription")
public record PushSubscriptionRequest(@NotBlank @Size(max = 1024) String endpoint, @NotNull @Valid Keys keys) {

    /** {@code p256dh}: uncompressed P-256 point; {@code auth}: 16 bytes. */
    public record Keys(@NotBlank @Size(max = 100) String p256dh, @NotBlank @Size(max = 32) String auth) {
    }
}
