package az.jeparla.teamchat;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What is kept of a typed text (#641). Passwords, one-time codes and card numbers that people send although the page
 * asks them not to are replaced by stars before the text is stored; phone numbers stay, the team needs them. The result
 * is never longer than the text.
 */
final class TeamChatText {

    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;
    private static final String STARS = "***";
    private static final String CODE_WORD = "(?:kod|code|код)";
    private static final String IS = "(?:\\s+(?:is|budur|это))?";

    /** 16 digits, together or in fours. */
    private static final Pattern CARD = Pattern.compile("(?<![\\d+])(?:\\d{4}[ -]?){3}\\d{4}(?!\\d)");

    /** After the word: anything behind a colon, otherwise only what has a digit ("I forgot my password" stays). */
    private static final Pattern PASSWORD = Pattern.compile("(?<!\\p{L})((?:(?:[sş][iıİ]fr[əe]|parol|password|passcode"
            + "|парол)\\p{L}*|p[iıİ]n(?:[ -]?" + CODE_WORD + "\\p{L}*)?|пин(?:[ -]?код\\p{L}*)?|cvv2?|cvc2?|otp)"
            + "(?!\\p{L})" + IS + ")(?:(\\s*[:=]\\s*)\\S{3,}|([\\s-]+)(?=\\S*\\d)\\S{3,})", FLAGS);

    /** Codes that are no secret (#708): of a product, an order, a post office or a discount. */
    private static final String OPEN_CODE = "(?:m[əe]hsul|art[iİ]kul|model|[üu]z[üu][kyğg]|s[ıi]r[ğg]a|boyunba[ğg]"
            + "|qolbaq|z[əe]nc[iİ]r|kulon|s[iİ]far[iİ][şs]|po[çc]t|promo|end[iİ]r[iİ]m|kupon"
            + "|product|item|article|ring|earring|necklace|bracelet|pendant|order|post|zip|discount|coupon"
            + "|товар|издели|артикул|модел|кольц|заказ|почтов|промо|купон|скид)\\p{L}*[\\s-]+";

    private static final Pattern CODE = Pattern.compile("(?<!\\p{L})(" + OPEN_CODE + ")?(" + CODE_WORD + "\\p{L}*" + IS
            + "[\\s:=-]*)\\d{4,8}(?!\\d)", FLAGS);

    private static final Pattern CODE_FIRST = Pattern.compile("(?<![\\d+])\\d{6}(?=\\s+" + CODE_WORD + "(?!lu))", FLAGS);

    /** A message that is nothing but six digits, unless they are written like a sum: 150000, 125 500. */
    private static final Pattern ONLY_CODE = Pattern.compile("(?!\\d{3}(?:000| \\d00)$)\\d{3}[ -]?\\d{3}");

    private TeamChatText() {
    }

    /** PostgreSQL text has no NUL. */
    static String clean(String text) {
        return text.replace("\0", "").strip();
    }

    static String kept(String text) {
        String said = clean(text);
        if (ONLY_CODE.matcher(said).matches()) {
            return STARS;
        }
        said = CARD.matcher(said).replaceAll(STARS);
        said = PASSWORD.matcher(said).replaceAll(found -> Matcher.quoteReplacement(found.group(1)
                + (found.group(2) != null ? found.group(2) : found.group(3)) + STARS));
        said = CODE.matcher(said).replaceAll(found -> Matcher.quoteReplacement(
                found.group(1) != null ? found.group() : found.group(2) + STARS));
        return CODE_FIRST.matcher(said).replaceAll(STARS);
    }
}
