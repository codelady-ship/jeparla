package az.jeparla.notification;

/**
 * Browser push of buyer notices (#365). {@code az.jeparla.push} implements it: it sends nothing while the VAPID keys
 * are not configured or the user has no subscription, and never inside the caller's transaction.
 */
public interface PushChannel {

    /**
     * Sends a push to every browser {@code userId} subscribed, after the current transaction commits (at once
     * without one). Failures are logged, never thrown.
     *
     * @param title already in the recipient's language
     * @param body  already in the recipient's language
     * @param url   absolute URL the notification opens, or null for the site's home page
     */
    void sendAfterCommit(long userId, String title, String body, String url);
}
