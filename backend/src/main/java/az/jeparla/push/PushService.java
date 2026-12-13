package az.jeparla.push;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.push.dto.PushKeyDto;
import az.jeparla.push.dto.PushSubscriptionRequest;
import java.net.URI;
import java.security.GeneralSecurityException;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Push subscriptions of the signed-in user (#365). The user is always the token's subject. The endpoint must be an
 * https URL of a known browser push service, so the server never posts to an address a caller picked (SSRF).
 */
@Service
@PreAuthorize("hasRole('USER')")
public class PushService {

    /** Most browsers one account keeps subscribed. */
    public static final int MAX_SUBSCRIPTIONS = 10;

    /**
     * Hosts of the browser push services (Chrome, Edge, Firefox, Safari), as a host or a domain suffix. Another
     * browser's service is added here when it appears.
     */
    static final List<String> PUSH_HOSTS = List.of("fcm.googleapis.com", ".notify.windows.com",
            ".push.services.mozilla.com", ".push.apple.com");

    private final PushStore store;
    private final PushProperties properties;

    public PushService(PushStore store, PushProperties properties) {
        this.store = store;
        this.properties = properties;
    }

    @Transactional(readOnly = true)
    public PushKeyDto key() {
        return properties.enabled() ? new PushKeyDto(true, properties.vapidPublicKey()) : new PushKeyDto(false, null);
    }

    /** Whether this browser ({@code endpoint}) is subscribed for the user. */
    @Transactional(readOnly = true)
    public boolean subscribed(String endpoint) {
        return endpoint != null && store.exists(CurrentUser.id(), endpoint.strip());
    }

    /**
     * Saves the subscription. 409 {@code push.disabled} while push is off; 400 {@code push.endpoint} or
     * {@code push.keys}; 409 {@code push.limit} over {@value #MAX_SUBSCRIPTIONS} browsers.
     */
    @Transactional
    public void subscribe(PushSubscriptionRequest request) {
        if (!properties.enabled()) {
            throw new ApiException(HttpStatus.CONFLICT, "push.disabled");
        }
        String endpoint = request.endpoint().strip();
        if (!allowedEndpoint(endpoint)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "push.endpoint", "endpoint");
        }
        String p256dh = request.keys().p256dh().strip();
        String auth = request.keys().auth().strip();
        if (!validKeys(p256dh, auth)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "push.keys", "keys");
        }
        long userId = CurrentUser.id();
        if (store.countOthers(userId, endpoint) >= MAX_SUBSCRIPTIONS) {
            throw new ApiException(HttpStatus.CONFLICT, "push.limit");
        }
        store.upsert(userId, endpoint, WebPushCrypto.encode(WebPushCrypto.decode(p256dh)),
                WebPushCrypto.encode(WebPushCrypto.decode(auth)));
    }

    /** Removes the user's subscription of this browser; unknown or someone else's is fine (idempotent). */
    @Transactional
    public void unsubscribe(String endpoint) {
        if (endpoint != null && !endpoint.isBlank()) {
            store.delete(CurrentUser.id(), endpoint.strip());
        }
    }

    /** An https URL on a known push service host, default port, no user info. */
    static boolean allowedEndpoint(String endpoint) {
        URI uri;
        try {
            uri = URI.create(endpoint);
        } catch (IllegalArgumentException e) {
            return false;
        }
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null
                || (uri.getPort() != -1 && uri.getPort() != 443)) {
            return false;
        }
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        return PUSH_HOSTS.stream().anyMatch(h -> h.startsWith(".") ? host.endsWith(h) : host.equals(h));
    }

    static boolean validKeys(String p256dh, String auth) {
        try {
            WebPushCrypto.publicKey(WebPushCrypto.decode(p256dh));
            return WebPushCrypto.decode(auth).length == 16;
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }
}
