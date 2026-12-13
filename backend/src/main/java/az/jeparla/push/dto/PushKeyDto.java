package az.jeparla.push.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Whether browser push is on (#365) and the VAPID public key a browser subscribes with.
 *
 * @param enabled   false while the server has no VAPID keys: the account page hides the switch
 * @param publicKey base64url uncompressed P-256 point, or null when off
 */
@Schema(name = "PushKey", requiredProperties = {"enabled"})
public record PushKeyDto(boolean enabled, String publicKey) {
}
