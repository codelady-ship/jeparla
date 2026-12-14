package az.jeparla.notification;

import az.jeparla.auth.AuthProperties;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.OptionalLong;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Tokens of the one-click unsubscribe link in buyer emails (#365): {@code <user id>.<HMAC-SHA256>}, base64url. They
 * do not expire, so a link in an old email still works, and only turn buyer emails off, nothing else. The key is
 * derived from {@code JEPARLA_JWT_SECRET} with a fixed label, so it is never the token signing key itself and no new
 * secret is needed; changing that secret makes the links in emails already sent stop working (the account settings
 * still do the same).
 */
@Component
public class UnsubscribeTokens {

    private static final String ALGORITHM = "HmacSHA256";
    private static final String LABEL = "jeparla-email-unsubscribe-v1";
    private static final Pattern TOKEN = Pattern.compile("([1-9][0-9]{0,18})\\.([A-Za-z0-9_-]{43})");

    private final byte[] key;

    @Autowired
    public UnsubscribeTokens(AuthProperties auth) {
        this(auth.jwtSecret());
    }

    UnsubscribeTokens(String secret) {
        this.key = hmac(secret.getBytes(StandardCharsets.UTF_8), LABEL);
    }

    /** The token for {@code userId}. */
    public String token(long userId) {
        return userId + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(signature(userId));
    }

    /** The user id of a valid token; empty for anything else (wrong format, wrong signature). */
    public OptionalLong verify(String token) {
        if (token == null) {
            return OptionalLong.empty();
        }
        var match = TOKEN.matcher(token.strip());
        if (!match.matches()) {
            return OptionalLong.empty();
        }
        long userId;
        try {
            userId = Long.parseLong(match.group(1));
        } catch (NumberFormatException e) {
            return OptionalLong.empty();
        }
        byte[] given = Base64.getUrlDecoder().decode(match.group(2));
        return MessageDigest.isEqual(given, signature(userId)) ? OptionalLong.of(userId) : OptionalLong.empty();
    }

    private byte[] signature(long userId) {
        return hmac(key, "unsubscribe:" + userId);
    }

    private static byte[] hmac(byte[] key, String data) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(new SecretKeySpec(key, ALGORITHM));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 is not available", e);
        }
    }
}
