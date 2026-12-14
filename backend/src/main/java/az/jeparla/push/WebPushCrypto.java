package az.jeparla.push;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * The cryptography of Web Push with the JDK only (#365): message encryption ({@code aes128gcm}, RFC 8188 and RFC
 * 8291) and the VAPID JWT (RFC 8292, ES256). P-256 keys travel as base64url: public keys as the 65-byte uncompressed
 * point, the private key as its 32-byte scalar. Checked against the example of RFC 8291 section 5.
 */
public final class WebPushCrypto {

    /** Record size in the aes128gcm header; one record carries the whole (small) message. */
    private static final int RECORD_SIZE = 4096;

    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64D = Base64.getUrlDecoder();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ECParameterSpec P256 = p256();

    private WebPushCrypto() {
    }

    // ------------------------------------------------------------------ keys

    public static byte[] decode(String base64url) {
        return B64D.decode(base64url.strip().replace('+', '-').replace('/', '_').replace("=", ""));
    }

    public static String encode(byte[] bytes) {
        return B64.encodeToString(bytes);
    }

    /** A P-256 public key from its uncompressed point (65 bytes, 0x04 || X || Y); throws when it is not one. */
    public static ECPublicKey publicKey(byte[] point) throws GeneralSecurityException {
        if (point.length != 65 || point[0] != 4) {
            throw new GeneralSecurityException("Not an uncompressed P-256 point");
        }
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(point, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(point, 33, 65));
        return (ECPublicKey) KeyFactory.getInstance("EC")
                .generatePublic(new ECPublicKeySpec(new ECPoint(x, y), P256));
    }

    /** A P-256 private key from its 32-byte scalar. */
    public static ECPrivateKey privateKey(byte[] scalar) throws GeneralSecurityException {
        if (scalar.length != 32) {
            throw new GeneralSecurityException("Not a 32-byte P-256 private key");
        }
        return (ECPrivateKey) KeyFactory.getInstance("EC")
                .generatePrivate(new ECPrivateKeySpec(new BigInteger(1, scalar), P256));
    }

    /** The uncompressed point of {@code key} (65 bytes). */
    public static byte[] point(ECPublicKey key) {
        byte[] out = new byte[65];
        out[0] = 4;
        copyFixed(key.getW().getAffineX(), out, 1);
        copyFixed(key.getW().getAffineY(), out, 33);
        return out;
    }

    /** A new P-256 key pair (the per-message key of the encryption, or a VAPID key pair). */
    public static KeyPair newKeyPair() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(new ECGenParameterSpec("secp256r1"), RANDOM);
            return generator.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("P-256 is not available", e);
        }
    }

    // ------------------------------------------------------------------ encryption

    /**
     * Encrypts {@code payload} for a subscription with a new key pair and salt: the request body of a push with
     * {@code Content-Encoding: aes128gcm}.
     *
     * @param userAgentPublic the subscription's {@code p256dh} key (65 bytes)
     * @param authSecret      the subscription's {@code auth} secret (16 bytes)
     */
    public static byte[] encrypt(byte[] payload, byte[] userAgentPublic, byte[] authSecret)
            throws GeneralSecurityException {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        return encrypt(payload, userAgentPublic, authSecret, newKeyPair(), salt);
    }

    /** {@link #encrypt(byte[], byte[], byte[])} with a given key pair and salt (the RFC example in the tests). */
    static byte[] encrypt(byte[] payload, byte[] userAgentPublic, byte[] authSecret, KeyPair server, byte[] salt)
            throws GeneralSecurityException {
        if (authSecret.length != 16) {
            throw new GeneralSecurityException("The auth secret is not 16 bytes");
        }
        if (payload.length > RECORD_SIZE - 17 - 86) {
            throw new GeneralSecurityException("Payload too large for one record");
        }
        ECPublicKey userAgent = publicKey(userAgentPublic);
        byte[] serverPublic = point((ECPublicKey) server.getPublic());

        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(server.getPrivate());
        agreement.doPhase(userAgent, true);
        byte[] ecdhSecret = agreement.generateSecret();

        // RFC 8291 section 3.4: IKM from the ECDH secret and the auth secret.
        byte[] keyInfo = concat("WebPush: info".getBytes(StandardCharsets.US_ASCII), new byte[] {0},
                userAgentPublic, serverPublic);
        byte[] ikm = hkdf(authSecret, ecdhSecret, keyInfo, 32);
        // RFC 8188 section 2.2 and 2.3: content encryption key and nonce.
        byte[] cek = hkdf(salt, ikm, info("Content-Encoding: aes128gcm"), 16);
        byte[] nonce = hkdf(salt, ikm, info("Content-Encoding: nonce"), 12);

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        // The last (and only) record ends with the delimiter 0x02, no padding.
        byte[] ciphertext = cipher.doFinal(concat(payload, new byte[] {2}));

        ByteBuffer header = ByteBuffer.allocate(16 + 4 + 1 + serverPublic.length);
        header.put(salt).putInt(RECORD_SIZE).put((byte) serverPublic.length).put(serverPublic);
        return concat(header.array(), ciphertext);
    }

    private static byte[] info(String label) {
        return concat(label.getBytes(StandardCharsets.US_ASCII), new byte[] {0});
    }

    /** HKDF-SHA256 (RFC 5869) for an output of at most 32 bytes: one expand round. */
    static byte[] hkdf(byte[] salt, byte[] ikm, byte[] info, int length) throws GeneralSecurityException {
        byte[] prk = hmac(salt, ikm);
        byte[] okm = hmac(prk, concat(info, new byte[] {1}));
        return Arrays.copyOf(okm, length);
    }

    private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        return mac.doFinal(data);
    }

    // ------------------------------------------------------------------ VAPID

    /**
     * The VAPID JWT (RFC 8292) for a push service origin: ES256, {@code aud} the origin, {@code exp} the given time,
     * {@code sub} the contact.
     */
    public static String vapidJwt(String audience, long expiresAtEpochSeconds, String subject, ECPrivateKey key)
            throws GeneralSecurityException {
        String header = encode("{\"typ\":\"JWT\",\"alg\":\"ES256\"}".getBytes(StandardCharsets.UTF_8));
        String claims = encode(("{\"aud\":\"" + json(audience) + "\",\"exp\":" + expiresAtEpochSeconds
                + ",\"sub\":\"" + json(subject) + "\"}").getBytes(StandardCharsets.UTF_8));
        String signingInput = header + "." + claims;
        // P1363 format: the raw R || S that JWS ES256 needs, not DER.
        Signature signature = Signature.getInstance("SHA256withECDSAinP1363Format");
        signature.initSign(key);
        signature.update(signingInput.getBytes(StandardCharsets.US_ASCII));
        return signingInput + "." + encode(signature.sign());
    }

    /** Whether the ES256 JWT {@code jwt} is signed by {@code key} (tests and the key check at start). */
    static boolean verifyJwt(String jwt, ECPublicKey key) throws GeneralSecurityException {
        int last = jwt.lastIndexOf('.');
        Signature signature = Signature.getInstance("SHA256withECDSAinP1363Format");
        signature.initVerify(key);
        signature.update(jwt.substring(0, last).getBytes(StandardCharsets.US_ASCII));
        return signature.verify(decode(jwt.substring(last + 1)));
    }

    /** {@code value} escaped for a JSON string. */
    static String json(String value) {
        StringBuilder out = new StringBuilder(value.length() + 8);
        for (char c : value.toCharArray()) {
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
                }
            }
        }
        return out.toString();
    }

    // ------------------------------------------------------------------ helpers

    private static ECParameterSpec p256() {
        try {
            AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
            parameters.init(new ECGenParameterSpec("secp256r1"));
            return parameters.getParameterSpec(ECParameterSpec.class);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("P-256 is not available", e);
        }
    }

    private static void copyFixed(BigInteger value, byte[] out, int offset) {
        byte[] bytes = value.toByteArray();
        int start = Math.max(0, bytes.length - 32);
        int length = bytes.length - start;
        System.arraycopy(bytes, start, out, offset + 32 - length, length);
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            out.writeBytes(part);
        }
        return out.toByteArray();
    }
}
