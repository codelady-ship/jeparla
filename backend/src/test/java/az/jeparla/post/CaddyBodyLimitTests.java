package az.jeparla.post;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.merchant.MerchantImageService;
import az.jeparla.merchant.MerchantVideoService;
import az.jeparla.verification.MerchantDocumentService;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * Browsers upload through Caddy ({@code deploy/Caddyfile}): its body limits must let through every file the API
 * accepts (#527), and only the store post video gets the higher one.
 */
class CaddyBodyLimitTests {

    private static final String UUID = "0b3a5a52-1111-4222-8333-444455556666";

    private static String caddyfile() throws IOException {
        // Gradle runs the tests in backend/.
        return Files.readString(Path.of("..", "deploy", "Caddyfile"));
    }

    /** The limit of {@code request_body @matcher} in bytes; Caddy's MB is 10^6 bytes, its MiB 2^20. */
    private static long limit(String matcher) throws IOException {
        Matcher found = Pattern.compile("request_body " + matcher + " \\{\\s*max_size (\\d+)(MB|MiB)\\s*}")
                .matcher(caddyfile());
        assertThat(found.find()).as("request_body %s", matcher).isTrue();
        return Long.parseLong(found.group(1)) * (found.group(2).equals("MB") ? 1_000_000L : 1L << 20);
    }

    @Test
    void theLargestPostVideoPasses() throws IOException {
        assertThat(limit("@post_video")).isBetween(MerchantPostService.VIDEO_MAX_BYTES,
                MerchantPostService.VIDEO_MAX_BYTES + (2L << 20));
    }

    @Test
    void everyOtherUploadPassesUnderTheLowerLimit() throws IOException {
        assertThat(limit("@other_body")).isLessThan(MerchantPostService.VIDEO_MAX_BYTES)
                .isGreaterThanOrEqualTo(MerchantPostService.PHOTO_MAX_BYTES)
                .isGreaterThanOrEqualTo(MerchantImageService.MAX_BYTES)
                .isGreaterThanOrEqualTo(MerchantVideoService.MAX_BYTES)
                .isGreaterThanOrEqualTo(MerchantDocumentService.MAX_BYTES);
    }

    @Test
    void theHigherLimitIsForThePathOfAPostVideoOnly() throws IOException {
        Matcher paths = Pattern.compile("(?m)^\\s*path (\\S+)$").matcher(caddyfile());
        assertThat(paths.find()).isTrue();
        String path = paths.group(1);
        assertThat(paths.find()).as("the same path in @other_body").isTrue();
        assertThat(paths.group(1)).isEqualTo(path);

        // In a Caddy path a * inside the pattern stands for anything but a slash.
        Pattern pattern = Pattern.compile("\\Q" + path.replace("*", "\\E[^/]*\\Q") + "\\E");
        String staged = "/jeparla-private/staging/";
        assertThat(staged + MerchantPostService.prefix(5L) + UUID + ".mp4").matches(pattern);
        assertThat(staged + MerchantPostService.prefix(5L) + UUID + ".jpg").doesNotMatch(pattern);
        assertThat(staged + "products/5/7/" + UUID + ".mp4").doesNotMatch(pattern);
        assertThat(staged + "documents/5/" + UUID + ".pdf").doesNotMatch(pattern);
    }
}
