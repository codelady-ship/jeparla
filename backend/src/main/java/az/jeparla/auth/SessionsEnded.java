package az.jeparla.auth;

/**
 * Sessions of a user ended (#374). Published inside the transaction that revoked them; what listens (the push
 * subscriptions of {@code az.jeparla.push}) acts after that commit, so it can never undo the revocation.
 *
 * @param userId       whose sessions ended
 * @param pushEndpoint the push endpoint of the browser that signed out, or null when every session of the user ended
 *                     (password reset, account blocked): then every browser of the user stops getting their notices
 */
public record SessionsEnded(long userId, String pushEndpoint) {

    /** Every session of the user ended. */
    public static SessionsEnded everywhere(long userId) {
        return new SessionsEnded(userId, null);
    }

    public boolean everywhere() {
        return pushEndpoint == null;
    }
}
