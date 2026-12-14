package az.jeparla.push;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** The SQL of push subscriptions (#365, V74). */
@Repository
public class PushStore {

    /** One browser subscription. */
    public record Subscription(long id, long userId, String endpoint, String p256dh, String auth) {
    }

    private final JdbcTemplate jdbc;

    public PushStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Saves the subscription for {@code userId}. An endpoint is one browser profile: subscribed again from another
     * account, it moves to that account (the browser now belongs to whoever signed in last).
     */
    public void upsert(long userId, String endpoint, String p256dh, String auth) {
        jdbc.update("""
                INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
                ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh,
                    auth = EXCLUDED.auth, created_at = now()
                """, userId, endpoint, p256dh, auth);
    }

    /** Removes the user's own subscription; someone else's endpoint is left alone. */
    public int delete(long userId, String endpoint) {
        return jdbc.update("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?", userId, endpoint);
    }

    /** Removes every subscription of the user (all sessions ended, #374). */
    public int deleteAllOf(long userId) {
        return jdbc.update("DELETE FROM push_subscriptions WHERE user_id = ?", userId);
    }

    /** Removes a subscription the push service says is gone (404, 410). */
    public void deleteById(long id) {
        jdbc.update("DELETE FROM push_subscriptions WHERE id = ?", id);
    }

    public boolean exists(long userId, String endpoint) {
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM push_subscriptions WHERE user_id = ? AND endpoint = ?", Integer.class, userId,
                endpoint);
        return count != null && count > 0;
    }

    /** Subscriptions of the user other than {@code endpoint}, for the limit. */
    public int countOthers(long userId, String endpoint) {
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM push_subscriptions WHERE user_id = ? AND endpoint <> ?", Integer.class, userId,
                endpoint);
        return count == null ? 0 : count;
    }

    public List<Subscription> forUser(long userId) {
        return jdbc.query("""
                SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? ORDER BY id
                """, (rs, i) -> new Subscription(rs.getLong("id"), rs.getLong("user_id"), rs.getString("endpoint"),
                rs.getString("p256dh"), rs.getString("auth")), userId);
    }
}
