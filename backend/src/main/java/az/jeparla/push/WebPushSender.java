package az.jeparla.push;

import az.jeparla.notification.PushChannel;
import az.jeparla.push.PushStore.Subscription;
import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.interfaces.ECPrivateKey;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Sends buyer notices by Web Push (#365). Off while {@link PushProperties} has no keys. A notice is sent after its
 * transaction commits, on a small background pool with a bounded queue, so neither a slow push service nor a rolled
 * back notice affects the caller; when the queue is full the push is dropped (the in-app notice stays). A push
 * service answering 404 or 410 means the browser unsubscribed: the subscription is removed. Logs carry the
 * subscription id only, never the endpoint.
 */
@Component
public class WebPushSender implements PushChannel {

    /** How long a push service keeps an undelivered push. */
    static final Duration TTL = Duration.ofDays(1);

    /** Longest body in a push; the full text is in the account. */
    static final int MAX_BODY = 400;

    private static final Logger log = LoggerFactory.getLogger(WebPushSender.class);

    private final PushStore store;
    private final PushProperties properties;
    private final Clock clock;
    private final HttpClient http;
    private final ThreadPoolExecutor pool;
    private final ECPrivateKey key;

    public WebPushSender(PushStore store, PushProperties properties, Clock clock) {
        this.store = store;
        this.properties = properties;
        this.clock = clock;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NEVER).build();
        this.pool = new ThreadPoolExecutor(1, 2, 60, TimeUnit.SECONDS, new ArrayBlockingQueue<>(500), runnable -> {
            Thread thread = new Thread(runnable, "web-push");
            thread.setDaemon(true);
            return thread;
        }, new ThreadPoolExecutor.AbortPolicy());
        ECPrivateKey parsed = null;
        if (properties.enabled()) {
            try {
                parsed = WebPushCrypto.privateKey(WebPushCrypto.decode(properties.vapidPrivateKey()));
            } catch (GeneralSecurityException e) {
                throw new IllegalStateException("jeparla.push: the VAPID private key is not valid", e);
            }
        }
        this.key = parsed;
    }

    @Override
    public void sendAfterCommit(long userId, String title, String body, String url) {
        if (!properties.enabled()) {
            return;
        }
        Runnable send = () -> submit(userId, title, body, url);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send.run();
                }
            });
        } else {
            send.run();
        }
    }

    private void submit(long userId, String title, String body, String url) {
        try {
            pool.execute(() -> sendNow(userId, payload(title, body, url)));
        } catch (RejectedExecutionException e) {
            log.warn("Web push queue full: a push to user {} was dropped", userId);
        }
    }

    /** The JSON the service worker reads: title, body and the URL to open. */
    static String payload(String title, String body, String url) {
        String text = body.length() > MAX_BODY ? body.substring(0, MAX_BODY - 1) + "…" : body;
        return "{\"title\":\"" + WebPushCrypto.json(title) + "\",\"body\":\"" + WebPushCrypto.json(text) + "\""
                + (url == null ? "" : ",\"url\":\"" + WebPushCrypto.json(url) + "\"") + "}";
    }

    /** Sends to every subscription of the user, now, on the calling thread. */
    void sendNow(long userId, String payload) {
        for (Subscription subscription : store.forUser(userId)) {
            try {
                int status = deliver(subscription, payload.getBytes(StandardCharsets.UTF_8));
                if (status == 404 || status == 410) {
                    store.deleteById(subscription.id());
                } else if (status >= 300) {
                    log.info("Web push {} answered {}", subscription.id(), status);
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            } catch (Exception e) {
                log.info("Web push {} failed: {}", subscription.id(), e.getClass().getSimpleName());
            }
        }
    }

    private int deliver(Subscription subscription, byte[] payload) throws Exception {
        URI endpoint = URI.create(subscription.endpoint());
        if (!PushService.allowedEndpoint(subscription.endpoint())) {
            // Not a known push service (e.g. saved before the list changed): never contacted, removed as gone.
            return 410;
        }
        byte[] body = WebPushCrypto.encrypt(payload, WebPushCrypto.decode(subscription.p256dh()),
                WebPushCrypto.decode(subscription.auth()));
        String audience = endpoint.getScheme() + "://" + endpoint.getHost();
        long expires = clock.instant().plus(Duration.ofHours(12)).getEpochSecond();
        String jwt = WebPushCrypto.vapidJwt(audience, expires, properties.subject(), key);
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .timeout(Duration.ofSeconds(15))
                .header("TTL", String.valueOf(TTL.toSeconds()))
                .header("Urgency", "normal")
                .header("Content-Type", "application/octet-stream")
                .header("Content-Encoding", "aes128gcm")
                .header("Authorization", "vapid t=" + jwt + ", k=" + properties.vapidPublicKey())
                .POST(HttpRequest.BodyPublishers.ofByteArray(body))
                .build();
        return http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    @PreDestroy
    void shutdown() {
        pool.shutdown();
    }
}
