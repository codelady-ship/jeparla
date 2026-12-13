package az.jeparla.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import az.jeparla.push.PushStore.Subscription;
import java.time.Clock;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Push sending (#365): nothing while off, the payload the service worker reads, unknown hosts never contacted. */
class WebPushSenderTests {

    private static final String AS_PRIVATE = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
    private static final String AS_PUBLIC =
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";

    private final PushStore store = mock(PushStore.class);

    @Test
    void offWithoutKeys() {
        WebPushSender sender = new WebPushSender(store, new PushProperties("", "", ""), Clock.systemUTC());
        sender.sendAfterCommit(1L, "Title", "Body", "https://jeparla.az/az/products/x");
        verifyNoInteractions(store);
        sender.shutdown();
    }

    @Test
    void thePayloadHasTheTitleTheShortenedBodyAndTheUrl() {
        assertThat(WebPushSender.payload("Qiymət \"düşdü\"", "Mətn", "https://jeparla.az/az/products/x"))
                .isEqualTo("{\"title\":\"Qiymət \\\"düşdü\\\"\",\"body\":\"Mətn\","
                        + "\"url\":\"https://jeparla.az/az/products/x\"}");
        assertThat(WebPushSender.payload("T", "B", null)).isEqualTo("{\"title\":\"T\",\"body\":\"B\"}");
        String longBody = "x".repeat(1000);
        assertThat(WebPushSender.payload("T", longBody, null)).hasSizeLessThan(WebPushSender.MAX_BODY + 40);
    }

    @Test
    void aSubscriptionOutsideTheKnownPushServicesIsRemovedWithoutAnyRequest() {
        WebPushSender sender = new WebPushSender(store,
                new PushProperties(AS_PUBLIC, AS_PRIVATE, "mailto:info@jeparla.az"), Clock.systemUTC());
        when(store.forUser(7L)).thenReturn(List.of(new Subscription(3L, 7L, "https://127.0.0.1/push",
                "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
                "BTBZMqHH6r4Tts7J_aSIgg")));

        sender.sendNow(7L, "{}");

        verify(store).deleteById(3L);
        sender.shutdown();
    }
}
