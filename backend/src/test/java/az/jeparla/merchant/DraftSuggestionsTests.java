package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.Optional;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Price and weight of a catalog page (#598); the same texts as frontend {@code autofill.test.ts}. */
class DraftSuggestionsTests {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "'Köhnə qiymət: 500 AZN\nYeni qiymət: 350 AZN' | 350 | ",
            "'Старая цена 500 манат, новая цена 350 манат' | 350 | ",
            "'Endirim 50 AZN, qiymət 450 AZN' | 450 | ",
            "'Çatdırılma 5 AZN. Qiymət 120 AZN' | 120 | ",
            "'Üzük 120 AZN, 5 AZN çatdırılma' | 120 | ",
            "'Qiymət: 100 USD' |  | ",
            "'Цена: 5000 руб' |  | ",
            "'Üzük ölçü 17 450 AZN' |  | ",
            "'Üzük № 12 450 AZN' |  | ",
            "'Üzük 300-500 AZN' |  | ",
            "'Üzük 300 AZN, sırğa 200 AZN' |  | ",
            "'Brilyant 0,25 q, qızıl üzük 585, 3,2 q' |  | 3.2",
            "'Вес камня 0,3 г, вес изделия 4 г' |  | 4",
            "'Çəki: 500 mq' |  | ",
            "'Üzüklər 4,00 q və 5,29 q' |  | ",
            "'Brilyant üzük 3,2 q' |  | 3.2",
            "'Qiymət: 1 250 AZN\nÇəki: 3,2 q' | 1250 | 3.2"
    })
    void onlyThePieceItselfIsRead(String text, BigDecimal price, BigDecimal weight) {
        DraftSuggestions read = DraftSuggestions.of(text);
        assertThat(Optional.ofNullable(read.price()).map(v -> v.compareTo(price == null ? BigDecimal.ZERO : price)))
                .isEqualTo(price == null ? Optional.empty() : Optional.of(0));
        assertThat(Optional.ofNullable(read.weight()).map(v -> v.compareTo(weight == null ? BigDecimal.ZERO : weight)))
                .isEqualTo(weight == null ? Optional.empty() : Optional.of(0));
    }
}
