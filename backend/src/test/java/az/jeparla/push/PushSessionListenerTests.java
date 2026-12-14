package az.jeparla.push;

import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import az.jeparla.auth.SessionsEnded;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;

/** Ended sessions remove push subscriptions (#374): one browser on logout, all of them when every session ended. */
class PushSessionListenerTests {

    private final PushStore store = mock(PushStore.class);
    private final PlatformTransactionManager transactions = mock(PlatformTransactionManager.class);
    private final PushSessionListener listener = new PushSessionListener(store, transactions);

    @Test
    void logoutRemovesOnlyThatBrowserOfThatUser() {
        listener.onSessionsEnded(new SessionsEnded(7L, " https://fcm.googleapis.com/fcm/send/abc "));
        verify(store).delete(7L, "https://fcm.googleapis.com/fcm/send/abc");
    }

    @Test
    void everySessionEndedRemovesEveryBrowserOfThatUser() {
        listener.onSessionsEnded(SessionsEnded.everywhere(7L));
        verify(store).deleteAllOf(7L);
    }

    @Test
    void aBlankEndpointRemovesNothing() {
        listener.onSessionsEnded(new SessionsEnded(7L, ""));
        verifyNoInteractions(store);
    }

    @Test
    void removesInItsOwnTransactionSoItCannotUndoTheRevocation() {
        listener.onSessionsEnded(SessionsEnded.everywhere(7L));
        verify(transactions).getTransaction(
                argThat(d -> d.getPropagationBehavior() == TransactionDefinition.PROPAGATION_REQUIRES_NEW));
    }

    @Test
    void aFailedRemovalDoesNotReachTheLogout() {
        when(store.deleteAllOf(7L)).thenThrow(new DataAccessResourceFailureException("down"));
        assertThatNoException().isThrownBy(() -> listener.onSessionsEnded(SessionsEnded.everywhere(7L)));
        verify(transactions).rollback(any());
        verify(transactions, never()).commit(any());
    }
}
