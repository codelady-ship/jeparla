package az.jeparla.push;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Base64;
import org.junit.jupiter.api.Test;

/** Web Push encryption and VAPID (#365) against the example of RFC 8291 section 5 and appendix A. */
class WebPushCryptoTests {

    private static final String PLAINTEXT = "When I grow up, I want to be a watermelon";
    private static final String AS_PRIVATE = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
    private static final String AS_PUBLIC =
            "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    private static final String UA_PUBLIC =
            "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String SALT = "DGv6ra1nlYgDCS1FRnbzlw";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";
    private static final String EXPECTED = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6"
            + "e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4"
            + "a-fN";

    @Test
    void encryptsTheRfc8291ExampleByteForByte() throws GeneralSecurityException {
        ECPrivateKey serverPrivate = WebPushCrypto.privateKey(WebPushCrypto.decode(AS_PRIVATE));
        ECPublicKey serverPublic = WebPushCrypto.publicKey(WebPushCrypto.decode(AS_PUBLIC));

        byte[] body = WebPushCrypto.encrypt(PLAINTEXT.getBytes(StandardCharsets.US_ASCII),
                WebPushCrypto.decode(UA_PUBLIC), WebPushCrypto.decode(AUTH), new KeyPair(serverPublic, serverPrivate),
                WebPushCrypto.decode(SALT));

        assertThat(WebPushCrypto.encode(body)).isEqualTo(EXPECTED);
    }

    @Test
    void aPublicKeyRoundTripsThroughItsPoint() throws GeneralSecurityException {
        byte[] point = WebPushCrypto.decode(AS_PUBLIC);
        assertThat(WebPushCrypto.point(WebPushCrypto.publicKey(point))).isEqualTo(point);
        KeyPair fresh = WebPushCrypto.newKeyPair();
        byte[] freshPoint = WebPushCrypto.point((ECPublicKey) fresh.getPublic());
        assertThat(freshPoint).hasSize(65);
        assertThat(WebPushCrypto.point(WebPushCrypto.publicKey(freshPoint))).isEqualTo(freshPoint);
    }

    @Test
    void aNewMessageUsesAFreshKeyAndSalt() throws GeneralSecurityException {
        byte[] payload = "{}".getBytes(StandardCharsets.UTF_8);
        byte[] first = WebPushCrypto.encrypt(payload, WebPushCrypto.decode(UA_PUBLIC), WebPushCrypto.decode(AUTH));
        byte[] second = WebPushCrypto.encrypt(payload, WebPushCrypto.decode(UA_PUBLIC), WebPushCrypto.decode(AUTH));
        assertThat(first).isNotEqualTo(second);
        // salt (16) + record size (4) + key id length (1) + key (65) + payload + delimiter + tag (16)
        assertThat(first).hasSize(16 + 4 + 1 + 65 + payload.length + 1 + 16);
    }

    @Test
    void rejectsKeysThatAreNotP256() {
        assertThatThrownBy(() -> WebPushCrypto.publicKey(new byte[65])).isInstanceOf(GeneralSecurityException.class);
        assertThatThrownBy(() -> WebPushCrypto.publicKey(new byte[33])).isInstanceOf(GeneralSecurityException.class);
        assertThatThrownBy(() -> WebPushCrypto.privateKey(new byte[31])).isInstanceOf(GeneralSecurityException.class);
        assertThatThrownBy(() -> WebPushCrypto.encrypt(new byte[1], WebPushCrypto.decode(UA_PUBLIC), new byte[8]))
                .isInstanceOf(GeneralSecurityException.class);
    }

    @Test
    void theVapidJwtIsAnEs256TokenForThePushServiceOrigin() throws GeneralSecurityException {
        ECPrivateKey key = WebPushCrypto.privateKey(WebPushCrypto.decode(AS_PRIVATE));
        ECPublicKey pub = WebPushCrypto.publicKey(WebPushCrypto.decode(AS_PUBLIC));

        String jwt = WebPushCrypto.vapidJwt("https://fcm.googleapis.com", 1_800_000_000L, "mailto:info@jeparla.az",
                key);

        String[] parts = jwt.split("\\.");
        assertThat(parts).hasSize(3);
        assertThat(new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8))
                .isEqualTo("{\"typ\":\"JWT\",\"alg\":\"ES256\"}");
        assertThat(new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8))
                .isEqualTo("{\"aud\":\"https://fcm.googleapis.com\",\"exp\":1800000000,"
                        + "\"sub\":\"mailto:info@jeparla.az\"}");
        assertThat(Base64.getUrlDecoder().decode(parts[2])).hasSize(64);
        assertThat(WebPushCrypto.verifyJwt(jwt, pub)).isTrue();
        assertThat(WebPushCrypto.verifyJwt(jwt, WebPushCrypto.publicKey(WebPushCrypto.decode(UA_PUBLIC)))).isFalse();
    }

    @Test
    void escapesJson() {
        assertThat(WebPushCrypto.json("a\"b\\c\nd\u0001")).isEqualTo("a\\\"b\\\\c\\nd\\u0001");
    }
}
