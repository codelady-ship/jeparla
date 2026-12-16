package az.jeparla.promo;

import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;

/**
 * The text of a code: {@code JP-XXXXXXXX} for a customer, {@code INF-XXXXXX} for an influencer. Random, without
 * letters and digits that look alike, and without any personal data.
 */
final class PromoCodeText {

    static final String ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private static final String CUSTOMER = "JP";
    private static final String INFLUENCER = "INF";
    private static final SecureRandom RANDOM = new SecureRandom();

    private PromoCodeText() {
    }

    static String customer() {
        return CUSTOMER + "-" + random(8);
    }

    static String influencer() {
        return INFLUENCER + "-" + random(6);
    }

    /** What a person typed, in the stored form: no spaces, upper case, the dash after the prefix put back. */
    static String normalize(String typed) {
        String text = typed.replaceAll("[\\s\\p{Pd}]", "").toUpperCase(Locale.ROOT).replace('İ', 'I');
        for (String prefix : List.of(INFLUENCER, CUSTOMER)) {
            if (text.startsWith(prefix)) {
                return prefix + "-" + text.substring(prefix.length());
            }
        }
        return text;
    }

    private static String random(int length) {
        StringBuilder text = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            text.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
        }
        return text.toString();
    }
}
