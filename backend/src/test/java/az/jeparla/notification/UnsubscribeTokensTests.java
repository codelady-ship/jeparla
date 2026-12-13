package az.jeparla.notification;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** One-click unsubscribe tokens (#365): bound to the user and the server secret, nothing else accepted. */
class UnsubscribeTokensTests {

    private final UnsubscribeTokens tokens = new UnsubscribeTokens("a-test-secret-of-at-least-32-bytes!!");

    @Test
    void aTokenNamesItsUser() {
        String token = tokens.token(42L);
        assertThat(token).matches("42\\.[A-Za-z0-9_-]{43}");
        assertThat(tokens.verify(token)).hasValue(42L);
        assertThat(tokens.verify(" " + token + " ")).hasValue(42L);
    }

    @Test
    void anotherUserOrAnotherSecretIsRejected() {
        String token = tokens.token(42L);
        String signature = token.substring(token.indexOf('.'));
        assertThat(tokens.verify("43" + signature)).isEmpty();
        assertThat(new UnsubscribeTokens("another-secret-of-at-least-32-bytes!").verify(token)).isEmpty();
    }

    @Test
    void malformedTokensAreRejected() {
        assertThat(tokens.verify(null)).isEmpty();
        assertThat(tokens.verify("")).isEmpty();
        assertThat(tokens.verify("42")).isEmpty();
        assertThat(tokens.verify("42.short")).isEmpty();
        assertThat(tokens.verify("0." + "A".repeat(43))).isEmpty();
        assertThat(tokens.verify("-1." + "A".repeat(43))).isEmpty();
        assertThat(tokens.verify("99999999999999999999." + "A".repeat(43))).isEmpty();
        String token = tokens.token(42L);
        char last = token.charAt(token.length() - 2);
        String tampered = token.substring(0, token.length() - 2) + (last == 'A' ? 'B' : 'A')
                + token.charAt(token.length() - 1);
        assertThat(tokens.verify(tampered)).isEmpty();
    }
}
