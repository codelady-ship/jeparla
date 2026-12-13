package az.jeparla.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import az.jeparla.common.error.ApiException;
import az.jeparla.push.dto.PushSubscriptionRequest;
import org.junit.jupiter.api.Test;

/** Push subscriptions (#365): only known push services (no SSRF), valid keys, nothing while push is off. */
class PushServiceTests {

    private static final String UA_PUBLIC =
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

    @Test
    void onlyHttpsEndpointsOfKnownPushServicesAreAccepted() {
        assertThat(PushService.allowedEndpoint("https://fcm.googleapis.com/fcm/send/abc:def")).isTrue();
        assertThat(PushService.allowedEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).isTrue();
        assertThat(PushService.allowedEndpoint("https://web.push.apple.com/QABC")).isTrue();
        assertThat(PushService.allowedEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x")).isTrue();

        assertThat(PushService.allowedEndpoint("http://fcm.googleapis.com/fcm/send/x")).isFalse();
        assertThat(PushService.allowedEndpoint("https://localhost/x")).isFalse();
        assertThat(PushService.allowedEndpoint("https://169.254.169.254/latest/meta-data")).isFalse();
        assertThat(PushService.allowedEndpoint("https://evil.example/fcm.googleapis.com")).isFalse();
        assertThat(PushService.allowedEndpoint("https://fcm.googleapis.com.evil.example/x")).isFalse();
        assertThat(PushService.allowedEndpoint("https://evilpush.apple.com/x")).isFalse();
        assertThat(PushService.allowedEndpoint("https://user@fcm.googleapis.com/x")).isFalse();
        assertThat(PushService.allowedEndpoint("https://fcm.googleapis.com:8443/x")).isFalse();
        assertThat(PushService.allowedEndpoint("not a url")).isFalse();
    }

    @Test
    void keysMustBeAP256PointAndASixteenByteSecret() {
        assertThat(PushService.validKeys(UA_PUBLIC, AUTH)).isTrue();
        assertThat(PushService.validKeys(UA_PUBLIC, "c2hvcnQ")).isFalse();
        assertThat(PushService.validKeys("AAAA", AUTH)).isFalse();
        assertThat(PushService.validKeys("%%%", AUTH)).isFalse();
    }

    @Test
    void whilePushIsOffNothingIsSaved() {
        PushStore store = mock(PushStore.class);
        PushService service = new PushService(store, new PushProperties("", "", ""));

        assertThat(service.key().enabled()).isFalse();
        assertThat(service.key().publicKey()).isNull();
        assertThatThrownBy(() -> service.subscribe(new PushSubscriptionRequest("https://fcm.googleapis.com/fcm/send/x",
                new PushSubscriptionRequest.Keys(UA_PUBLIC, AUTH))))
                .isInstanceOf(ApiException.class).hasMessageContaining("push.disabled");
        verifyNoInteractions(store);
    }
}
