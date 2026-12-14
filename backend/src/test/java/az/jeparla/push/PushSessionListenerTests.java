package az.jeparla.push;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import az.jeparla.auth.SessionsEnded;
import org.junit.jupiter.api.Test;

/** Ended sessions remove push subscriptions (#374): one browser on logout, all of them when every session ended. */
class PushSessionListenerTests {

    private final PushStore store = mock(PushStore.class);
    private final PushSessionListener listener = new PushSessionListener(store);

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
}
