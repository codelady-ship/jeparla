package az.jeparla.promo;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Codes as people type them (#399). */
class PromoCodeTextTests {

    @Test
    void codesAreRandomAndOfTwoKinds() {
        assertThat(PromoCodeText.customer()).matches("JP-[" + PromoCodeText.ALPHABET + "]{8}")
                .isNotEqualTo(PromoCodeText.customer());
        assertThat(PromoCodeText.influencer()).matches("INF-[" + PromoCodeText.ALPHABET + "]{6}");
    }

    @Test
    void spacesCaseAndDashesDoNotMatter() {
        assertThat(PromoCodeText.normalize(" jp 2345 abcd ")).isEqualTo("JP-2345ABCD");
        assertThat(PromoCodeText.normalize("JP–2345ABCD")).isEqualTo("JP-2345ABCD");
        assertThat(PromoCodeText.normalize("İnf-abc234")).isEqualTo("INF-ABC234");
        assertThat(PromoCodeText.normalize("hello")).isEqualTo("HELLO");
    }
}
