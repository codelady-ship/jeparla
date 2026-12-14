package az.jeparla.push;

import az.jeparla.auth.SessionsEnded;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Removes push subscriptions when sessions end (#374): on logout the subscription of that browser, on a password
 * reset or a blocked account every subscription of the user. Otherwise a browser shared with someone else would keep
 * showing the signed-out user's notices (product names, prices). Runs in the transaction that ended the sessions.
 */
@Component
class PushSessionListener {

    private final PushStore store;

    PushSessionListener(PushStore store) {
        this.store = store;
    }

    @EventListener
    void onSessionsEnded(SessionsEnded event) {
        if (event.everywhere()) {
            store.deleteAllOf(event.userId());
        } else if (!event.pushEndpoint().isBlank()) {
            store.delete(event.userId(), event.pushEndpoint().strip());
        }
    }
}
