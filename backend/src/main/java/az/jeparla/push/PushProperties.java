package az.jeparla.push;

import java.security.GeneralSecurityException;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Web Push settings (#365), bound from {@code jeparla.push.*}. Both keys empty: push is off (the account page hides
 * the switch, nothing is sent). One key without the other, a key that is not a P-256 key, or a pair whose halves do
 * not belong together stops the start. Generate a pair with {@code npx web-push generate-vapid-keys} (base64url).
 *
 * @param vapidPublicKey  {@code JEPARLA_PUSH_VAPID_PUBLIC_KEY}: uncompressed P-256 point, base64url (87 characters)
 * @param vapidPrivateKey {@code JEPARLA_PUSH_VAPID_PRIVATE_KEY}: P-256 scalar, base64url (43 characters); secret
 * @param subject         {@code JEPARLA_PUSH_SUBJECT}: contact for the push services, a {@code mailto:} address or
 *                        an https URL (defaults to the public site URL)
 */
@ConfigurationProperties("jeparla.push")
public record PushProperties(
        @DefaultValue("") String vapidPublicKey,
        @DefaultValue("") String vapidPrivateKey,
        @DefaultValue("") String subject) {

    public PushProperties {
        vapidPublicKey = vapidPublicKey == null ? "" : vapidPublicKey.strip();
        vapidPrivateKey = vapidPrivateKey == null ? "" : vapidPrivateKey.strip();
        subject = subject == null ? "" : subject.strip();
        if (vapidPublicKey.isEmpty() != vapidPrivateKey.isEmpty()) {
            throw new IllegalArgumentException(
                    "jeparla.push: set both JEPARLA_PUSH_VAPID_PUBLIC_KEY and JEPARLA_PUSH_VAPID_PRIVATE_KEY, or neither");
        }
        if (!vapidPublicKey.isEmpty()) {
            try {
                ECPublicKey pub = WebPushCrypto.publicKey(WebPushCrypto.decode(vapidPublicKey));
                ECPrivateKey key = WebPushCrypto.privateKey(WebPushCrypto.decode(vapidPrivateKey));
                if (!WebPushCrypto.verifyJwt(WebPushCrypto.vapidJwt("https://check", 0, "mailto:check", key), pub)) {
                    throw new IllegalArgumentException("jeparla.push: the VAPID public and private keys do not match");
                }
            } catch (GeneralSecurityException | IllegalArgumentException e) {
                if (e instanceof IllegalArgumentException iae && iae.getMessage() != null
                        && iae.getMessage().startsWith("jeparla.push")) {
                    throw iae;
                }
                throw new IllegalArgumentException("jeparla.push: the VAPID keys are not base64url P-256 keys");
            }
            if (!(subject.startsWith("mailto:") || subject.startsWith("https://"))) {
                throw new IllegalArgumentException("jeparla.push.subject must be a mailto: address or an https URL");
            }
        }
    }

    /** Whether push is configured. */
    public boolean enabled() {
        return !vapidPublicKey.isEmpty();
    }

    /** The secret key never appears in logs or failure analysis output. */
    @Override
    public String toString() {
        return "PushProperties[vapidPublicKey=" + vapidPublicKey + ", vapidPrivateKey="
                + (vapidPrivateKey.isEmpty() ? "" : "***") + ", subject=" + subject + "]";
    }
}
