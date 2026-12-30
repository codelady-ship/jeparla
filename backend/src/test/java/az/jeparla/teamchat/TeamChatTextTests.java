package az.jeparla.teamchat;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** No password, code or card number is kept in the team chat (#641). */
class TeamChatTextTests {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "Şifrəm: Salam!dunya, açılmır | Şifrəm: *** açılmır",
        "sifre qizil2026 yazıram | sifre *** yazıram",
        "My password is Gold$2026 ok | My password is *** ok",
        "Пароль: секрет1 | Пароль: ***",
        "PİN 4821 | PİN ***",
        "SMS kodu 482193 gəldi | SMS kodu *** gəldi",
        "The code is 4821. | The code is ***.",
        "код: 482193 | код: ***",
        "482193 kodu gəldi | *** kodu gəldi",
        "482193 | ***",
        "Kart 4169 7388 1234 5678 | Kart ***",
        "4169738812345678 | ***",
    })
    void secretsBecomeStars(String said, String kept) {
        assertThat(TeamChatText.kept(said)).isEqualTo(kept);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "Şifrəmi unutmuşam, nə edim?",
        "I forgot my password",
        "Nömrəm 050 765 43 21, +994 50 765 43 21",
        "Pink gold 585 olar?",
        "Qiymət 1250 AZN, 3,2 q",
        "Promo kod işləmir",
        "<b>salam</b>",
    })
    void everythingElseStays(String said) {
        assertThat(TeamChatText.kept(said)).isEqualTo(said);
    }

    @Test
    void neverLongerThanWhatWasTyped() {
        String full = "pin 123 ".repeat(250).strip();
        assertThat(TeamChatText.kept(full).length()).isLessThanOrEqualTo(full.length());
        assertThat(TeamChatText.kept(" a\0b ")).isEqualTo("ab");
    }
}
