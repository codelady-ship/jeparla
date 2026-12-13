package az.jeparla.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.security.KeyPair;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import org.junit.jupiter.api.Test;

/** Push settings (#365): off without keys, a broken or mismatched pair stops the start, the secret is not logged. */
class PushPropertiesTests {

    private static String[] pair() {
        KeyPair pair = WebPushCrypto.newKeyPair();
        byte[] scalar = ((ECPrivateKey) pair.getPrivate()).getS().toByteArray();
        byte[] fixed = new byte[32];
        int start = Math.max(0, scalar.length - 32);
        System.arraycopy(scalar, start, fixed, 32 - (scalar.length - start), scalar.length - start);
        return new String[] {WebPushCrypto.encode(WebPushCrypto.point((ECPublicKey) pair.getPublic())),
                WebPushCrypto.encode(fixed)};
    }

    @Test
    void withoutKeysPushIsOff() {
        PushProperties off = new PushProperties("", " ", "");
        assertThat(off.enabled()).isFalse();
        assertThat(new PushProperties(null, null, null).enabled()).isFalse();
    }

    @Test
    void aMatchingPairTurnsItOnAndTheSecretStaysOutOfLogs() {
        String[] keys = pair();
        PushProperties on = new PushProperties(keys[0], keys[1], "mailto:info@jeparla.az");
        assertThat(on.enabled()).isTrue();
        assertThat(on.toString()).contains(keys[0]).doesNotContain(keys[1]).contains("***");
    }

    @Test
    void halfAPairABrokenKeyAMismatchOrNoContactStopTheStart() {
        String[] keys = pair();
        String[] other = pair();
        assertThatThrownBy(() -> new PushProperties(keys[0], "", "mailto:a@b.az"))
                .hasMessageContaining("set both");
        assertThatThrownBy(() -> new PushProperties("not-a-key", keys[1], "mailto:a@b.az"))
                .hasMessageContaining("not base64url P-256");
        assertThatThrownBy(() -> new PushProperties(keys[0], other[1], "mailto:a@b.az"))
                .hasMessageContaining("do not match");
        assertThatThrownBy(() -> new PushProperties(keys[0], keys[1], "http://localhost:3000"))
                .hasMessageContaining("subject");
    }
}
