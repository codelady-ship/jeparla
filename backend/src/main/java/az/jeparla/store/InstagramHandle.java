package az.jeparla.store;

import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Instagram account of a store (#349), as the seller writes it: {@code @handle} or a link to the profile on
 * instagram.com ({@code https://www.instagram.com/handle/}, also with {@code m.}, without the scheme or with a
 * query such as {@code ?igsh=...}). Only the bare handle is kept (V72 {@code stores_instagram}); the public page
 * builds the link from it, so a stored value can never point anywhere but instagram.com.
 *
 * <p>A handle is 1 to 30 letters, digits, dots and underscores, not starting or ending with a dot and without two
 * dots in a row (Instagram's own rule). Links to a post, a reel or another page of Instagram are not a profile and
 * are refused. Same rule as {@code parseInstagram} in frontend/src/lib/merchant/posts.ts.
 */
public final class InstagramHandle {

    public static final int MAX_INPUT = 200;

    private static final Pattern HANDLE = Pattern.compile("[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?");
    private static final Pattern AT_HANDLE = Pattern.compile("@(" + HANDLE.pattern() + ")");
    private static final Pattern PROFILE_LINK = Pattern.compile(
            "(?i)(?:https?://)?(?:www\\.|m\\.)?instagram\\.com/(" + HANDLE.pattern() + ")/?(?:[?#].*)?");
    /** Paths of instagram.com that are not a profile. */
    private static final Set<String> RESERVED = Set.of("p", "reel", "reels", "explore", "stories", "accounts", "tv",
            "direct", "about", "legal", "developer");

    private InstagramHandle() {
    }

    /** The handle of {@code input}, or empty when it is neither an {@code @handle} nor a profile link. */
    public static Optional<String> parse(String input) {
        if (input == null || input.length() > MAX_INPUT) {
            return Optional.empty();
        }
        String value = input.strip();
        Matcher at = AT_HANDLE.matcher(value);
        Matcher link = PROFILE_LINK.matcher(value);
        String handle;
        if (at.matches()) {
            handle = at.group(1);
        } else if (link.matches()) {
            handle = link.group(1);
        } else {
            return Optional.empty();
        }
        if (handle.contains("..") || RESERVED.contains(handle.toLowerCase(Locale.ROOT))) {
            return Optional.empty();
        }
        return Optional.of(handle);
    }

    /** The profile link of a stored handle. */
    public static String url(String handle) {
        return "https://www.instagram.com/" + handle + "/";
    }
}
