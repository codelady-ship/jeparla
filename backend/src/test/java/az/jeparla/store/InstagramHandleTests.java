package az.jeparla.store;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** The Instagram account of a store (#349): an @handle or a profile link on instagram.com, kept as the handle. */
class InstagramHandleTests {

    @ParameterizedTest
    @CsvSource({
            "@ayzer.zergerlik, ayzer.zergerlik",
            "' @ayzer_1 ', ayzer_1",
            "@a, a",
            "https://www.instagram.com/ayzer.zergerlik/, ayzer.zergerlik",
            "https://instagram.com/ayzer, ayzer",
            "http://instagram.com/ayzer, ayzer",
            "instagram.com/ayzer, ayzer",
            "www.instagram.com/ayzer/, ayzer",
            "https://m.instagram.com/ayzer, ayzer",
            "HTTPS://WWW.INSTAGRAM.COM/Ayzer, Ayzer",
            "https://www.instagram.com/ayzer?igsh=MWQ1ZGUxMzBkMA==, ayzer",
            "https://www.instagram.com/ayzer/#top, ayzer",
    })
    void handlesAndProfileLinksGiveTheHandle(String input, String handle) {
        assertThat(InstagramHandle.parse(input)).contains(handle);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "", "ayzer", "@", "@.ayzer", "@ayzer.", "@a..b", "@ayzer zergerlik", "@ayzer!",
            "@aaaaaaaaaabbbbbbbbbbccccccccccd",
            "https://www.instagram.com/", "https://www.instagram.com/p/C1x2y3/", "https://www.instagram.com/reel/abc/",
            "https://www.instagram.com/explore/", "https://www.instagram.com/ayzer/tagged/",
            "https://instagram.com.evil.example/ayzer", "https://evil.example/instagram.com/ayzer",
            "https://www.facebook.com/ayzer", "javascript:alert(1)", "ftp://instagram.com/ayzer",
    })
    void anythingElseIsRefused(String input) {
        assertThat(InstagramHandle.parse(input)).isEmpty();
    }

    @Test
    void theLinkIsBuiltFromTheHandleOnly() {
        assertThat(InstagramHandle.url("ayzer.zergerlik")).isEqualTo("https://www.instagram.com/ayzer.zergerlik/");
        assertThat(InstagramHandle.parse(null)).isEmpty();
        assertThat(InstagramHandle.parse("@" + "a".repeat(250))).isEmpty();
    }
}
