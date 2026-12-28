package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.Test;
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
            "'Qızıl üzük 585, qiymət 45 azn/ay' |  | ",
            "'Qızıl üzük 585, Qiymət: 45 azn ayda' |  | ",
            "'Qızıl üzük 585, Qiymət: 45 azn hər ay' |  | ",
            "'Qızıl üzük 585, Qiymət: 45 azn aylıq' |  | ",
            "'Qızıl üzük 585, Цена 45 манат/мес' |  | ",
            "'Qızıl üzük 585, Price: 45 AZN/month' |  | ",
            "'Qızıl üzük 585, Qiymət: 150 azn/q' |  | ",
            "'Qızıl üzük 585, Qiymət: 450 AZN' | 450 | ",
            "'Qızıl üzük 585, Qiymət 450 azn, 45 azn/ay' | 450 | ",
            "'Qızıl üzük 585, zəmanət 12 ay 450 azn' | 450 | ",
            "'Qızıl üzük 585, kredit var 450 azn' | 450 | ",
            "'Qızıl üzük 585, kredit yoxdur 450 azn' | 450 | ",
            "'Qızıl üzük 585, 450 azn / Ay formalı' | 450 | ",
            "'Qızıl üzük 585, 45 azn/ay' |  | ",
            "'Qızıl üzük 585, 45 azn / ay' |  | ",
            "'Qızıl üzük 585 hər ay 45 azn' |  | ",
            "'Qızıl üzük 585, kredit 45 azn' |  | ",
            "'Qızıl üzük 585, 12 ay 45 azn' |  | ",
            "'Qızıl üzük 585, ayına 45 azn' |  | ",
            "'Кольцо золото 585, 45 манат/мес' |  | ",
            "'Qızıl üzük 585, 450 azn, 45 azn/ay' | 450 | ",
            "'Qızıl üzük 585, 450 azn kredit var' | 450 | ",
            "'Qızıl üzük 585, kreditsiz 450 azn' | 450 | ",
            "'Qızıl üzük 585, 12 ay zəmanət 450 azn' | 450 | ",
            "'Gümüş ay sırğa 925 90 azn' | 90 | ",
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
            "'Qiymət: 1 250 AZN\nÇəki: 3,2 q' | 1250 | 3.2",
            // #609
            "'Qiymət 500 AZN, endirimdən sonra 350 AZN' | 350 | ",
            "'Qiymət 500 AZN, endirim qiyməti 350 AZN' | 350 | ",
            "'Endirim qiyməti: 350 AZN\nQiymət: 500 AZN' | 350 | ",
            "'Price 500 AZN, after discount 350 AZN' | 350 | ",
            "'Цена 500 манат, после скидки 350 манат' | 350 | ",
            "'Üzük 500 AZN, 350 AZN endirimdən sonra' | 350 | ",
            "'Üzük 500 AZN endirimdən sonra 350 AZN' | 350 | ",
            "'Çatdırılma: Bakı 5 AZN, rayonlar 10 AZN\nQiymət: soruşun' |  | ",
            "'Çatdırılma 5 AZN, qiymət 120 AZN' | 120 | ",
            "'Üzük 1 qram 150 AZN' |  | ",
            "'Qızıl üzük, 150 AZN/q, çəki 3,2 q' |  | 3.2",
            "'Üzük 3,2 q 450 AZN' | 450 | 3.2",
            "'Zümrüd 0,4 q, qızıl üzük 585' |  | ",
            "'Yaqut: 0,3 q\nQızıl üzük 585' |  | ",
            "'Изумруд 0,3 г, золотое кольцо 585' |  | ",
            "'Emerald 0.4 g, gold ring 585' |  | ",
            "'Qızıl üzük 585, 0,3 q brilyant' |  | ",
            "'Brilyant (0,25 q), qızıl üzük 585' |  | ",
            "'Daşın ümumi çəkisi 0,3 q\nQızıl üzük 585' |  | ",
            "'Qızıl üzük 3,2 q brilyant qaşlı' |  | 3.2",
            "'Qızıl üzük 3,2 q, zümrüd 0,4 q' |  | 3.2",
            // #613
            "'Gümüş üzük 925\n4,1 q\nSirkon daş\n60 AZN' | 60 | 4.1",
            "'Qızıl üzük\nƏyar: 585\nÇəkisi: 3,2 q\nDaş: brilyant' |  | 3.2",
            "'Qızıl üzük\nƏyar: 585\nÇəkisi: 3,2 q\nDaşlar: 5 ədəd, 0,3 q' |  | 3.2",
            "'350 AZN endirimdən sonra\n500 AZN' | 350 | ",
            "'Endirim qiymətdən 50 AZN, qiymət 500 AZN' | 500 | ",
            "'Çatdırılma: Bakı 5 AZN\nRayonlar 10 AZN\nQiymət: soruşun' |  | ",
            "'Qızıl sırğa 585, 1,0 q 150 AZN' | 150 | 1.0",
            "'Üzük 450 AZN\nÇatdırılma pulsuz' | 450 | ",
            "'Üzük 450 AZN, çatdırılma pulsuz' | 450 | ",
            "'Üzük 450 AZN çatdırılma var' | 450 | ",
            "'Çəki 1 q\n150 AZN' | 150 | 1",
            // #616
            "'Üzük\nEndirim qiymətinə: 480 AZN\n600 AZN' | 480 | ",
            "'Üzük\nÇatdırılma pulsuz 100 AZN-dən' |  | ",
            "'Üzük\nÇatdırılma var: 5 AZN' |  | ",
            "'Qızıl üzük 585\n0,3 q\nbrilyant' |  | ",
            "'Qızıl üzük 585\nDaş: sapfir, çəki: 3,2 q' |  | 3.2",
            "'Gold ring 14K\nStones: diamonds 0.3 ct; weight: 3.2 g' |  | 3.2",
            "'Золотое кольцо 585\nКамень: сапфир, вес изделия 3,2 г' |  | 3.2",
            "'Üzük 480 AZN rayonlara göndərilir' | 480 | ",
            "'Üzük 480 AZN bölgələrə çatdırılma pulsuz' | 480 | ",
            "'Çatdırılma pulsuz 100 AZN-dən yuxarı\nÜzük 480 AZN' | 480 | ",
            "'Üzük 480 AZN çatdırılma daxil' | 480 | ",
            "'Qızıl üzük 585\nDaşlar - 5 ədəd, 0,3 q' |  | ",
            "'Üzük 120 AZN, 10 AZN rayonlar' | 120 | ",
            "'Üzük 120 AZN, 5 AZN rayonlara çatdırılma' | 120 | ",
            "'Daşlar: 5 ədəd çəki: 0,3 q\nQızıl üzük 585' |  | ",
            // #616, second check
            "'Üzük\nДоставка бесплатная от 100 манат' |  | ",
            "'Ring\nShipping free from 100 AZN' |  | ",
            "'Üzük\nEndirim qiymətimiz 480 AZN\n600 AZN' | 480 | ",
            "'Üzük\nÜnvan: Nəsimi rayonu 480 AZN' | 480 | ",
            "'Qızıl üzük 585\nDaş: sapfir, üzüyün çəkisi 3,2 q' |  | 3.2",
            "'Ring 480 AZN\nDelivery free over 100 AZN' | 480 | ",
            "'Üzük 480 AZN çatdırılma ilə' | 480 | ",
            "'Üzük 480 AZN\n100 AZN və yuxarı çatdırılma pulsuz' | 480 | ",
            "'Qızıl üzük 585\n3,2 q\nBrilyant' |  | 3.2",
            "'Gold ring\nStones: diamonds, weight 0.3 g\nWeight 3.2 g' |  | 3.2",
            "'Gold ring\nStones: diamonds, weight 0.3 g' |  | ",
            "'Üzük\nEndirim qiymətimizlə 480 AZN\n600 AZN' | 480 | ",
            "'Üzük\nEndirim qiymətində 480 AZN\nQiymət 600 AZN' | 480 | ",
            "'Üzük\nEndirim sonrası 480 AZN\nQiymət 600 AZN' | 480 | ",
            "'Endirimdən qiymət 480 AZN\nQiymət 600 AZN' | 480 | ",
            "'Ring from 480 AZN, free delivery' | 480 | ",
            "'Кольцо от 480 AZN, доставка бесплатно' | 480 | ",
            // #622: a part of the price
            "'Qızıl üzük 585\nAyda 45 AZN' |  | ",
            "'Qızıl üzük 585\nİlkin ödəniş 100 AZN' |  | ",
            "'Qızıl üzük 585\nBeh 50 AZN' |  | ",
            "'Кольцо\nВ месяц 45 манат' |  | ",
            "'Qızıl üzük 585, 450 AZN, ayda 45 AZN' | 450 | ",
            "'Üzük 450 AZN hissə-hissə ödəniş var' | 450 | "
    })
    void onlyThePieceItselfIsRead(String text, BigDecimal price, BigDecimal weight) {
        DraftSuggestions read = DraftSuggestions.of(text);
        assertThat(Optional.ofNullable(read.price()).map(v -> v.compareTo(price == null ? BigDecimal.ZERO : price)))
                .isEqualTo(price == null ? Optional.empty() : Optional.of(0));
        assertThat(Optional.ofNullable(read.weight()).map(v -> v.compareTo(weight == null ? BigDecimal.ZERO : weight)))
                .isEqualTo(weight == null ? Optional.empty() : Optional.of(0));
    }

    @Test
    void aPageOfGreekCapitalsIsReadAtOnce() {
        String page = "Üzük Çəki: 3,2 q " + "Σ".repeat(DraftSuggestions.MAX_TEXT - 40);
        assertTimeoutPreemptively(Duration.ofSeconds(2), () -> {
            for (int i = 0; i < 20; i++) {
                assertThat(DraftSuggestions.of(page).weight()).isEqualByComparingTo("3.2");
            }
        });
    }
}
