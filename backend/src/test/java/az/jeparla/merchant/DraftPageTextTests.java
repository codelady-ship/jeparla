package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The page text of an uploaded catalog PDF is untrusted: reading it stays cheap whatever it holds. */
class DraftPageTextTests {

    @Test
    void longPageTextIsReadInBoundedTime() {
        List<String> pages = List.of(
                "price" + " ".repeat(200_000),
                "111\u00A0".repeat(50_000),
                "111 ".repeat(50_000));
        for (String page : pages) {
            DraftSuggestions suggestions = assertTimeoutPreemptively(Duration.ofSeconds(20),
                    () -> MerchantDraftService.suggestions(page));
            assertThat(suggestions.price()).isNull();
            assertThat(suggestions.text()).hasSizeLessThanOrEqualTo(DraftSuggestions.MAX_TEXT);
        }
    }

    @Test
    void anOrdinaryPageIsReadAsBefore() {
        DraftSuggestions suggestions = MerchantDraftService.suggestions(
                "Leyla  üzük\r\nÇəki:   3,2 q\r\nQiymət:  1\u00A0250,50 AZN\r\n");
        assertThat(suggestions.name()).isEqualTo("Leyla üzük");
        assertThat(suggestions.weight()).isEqualByComparingTo(new BigDecimal("3.2"));
        assertThat(suggestions.price()).isEqualByComparingTo(new BigDecimal("1250.50"));
        assertThat(MerchantDraftService.suggestions(" \n ").name()).isNull();
    }
}
