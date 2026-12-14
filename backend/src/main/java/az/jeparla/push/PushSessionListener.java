package az.jeparla.push;

import az.jeparla.auth.SessionsEnded;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Removes push subscriptions when sessions end (#374): on logout the subscription of that browser, on a password
 * reset or a blocked account every subscription of the user. Otherwise a browser shared with someone else would keep
 * showing the signed-out user's notices (product names, prices). Runs after the revocation commits, in its own
 * transaction, so a failure here can never undo a logout or keep a session alive.
 */
@Component
class PushSessionListener {

    private static final Logger log = LoggerFactory.getLogger(PushSessionListener.class);

    private final PushStore store;
    private final TransactionTemplate tx;

    PushSessionListener(PushStore store, PlatformTransactionManager transactions) {
        this.store = store;
        this.tx = new TransactionTemplate(transactions);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    void onSessionsEnded(SessionsEnded event) {
        try {
            tx.executeWithoutResult(status -> remove(event));
        } catch (RuntimeException e) {
            log.warn("Push subscriptions of user {} not removed after sessions ended: {}", event.userId(),
                    e.getClass().getSimpleName());
        }
    }

    private void remove(SessionsEnded event) {
        if (event.everywhere()) {
            store.deleteAllOf(event.userId());
        } else if (!event.pushEndpoint().isBlank()) {
            store.delete(event.userId(), event.pushEndpoint().strip());
        }
    }
}
