package az.jeparla.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.common.error.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class ChatContentTests {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static JsonNode json(String text) {
        return JSON.readTree(text.replace('\'', '"'));
    }

    @Test
    void masksLongNumbersOfTheSeller() {
        assertThat(ChatContent.message(ChatSender.SELLER, json("{'text': 'üzük 585, tel +994 50 123-45-67, 450 azn'}")))
                .isEqualTo("{\"text\":\"üzük 585, tel ***, 450 azn\"}");
    }

    @ParameterizedTest
    @ValueSource(strings = {"{'say': 'ask.price'}", "{'say': 'photo.refused', 'params': {'reason': 'x'}, 'photo': 'p1'}",
            "{'card': 'i1', 'values': {'price': '450'}, 'photos': ['p1']}", "{'list': {'ready': 1, 'rest': 0}}",
            "{'closing': {'count': 2, 'documents': false}}", "{'resume': {'at': '2026-12-07T06:00:00.000Z', 'sent': 0, 'open': [{'name': '', 'missing': ['photo']}],"
                    + " 'question': {'say': 'ask.price'}}}"})
    void keepsWhatTheBotSays(String content) {
        assertThat(JSON.readTree(ChatContent.message(ChatSender.BOT, json(content)))).isEqualTo(json(content));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "SELLER | {}",
            "SELLER | {\"text\": 5}",
            "SELLER | {\"text\": \"a\", \"password\": \"b\"}",
            "SELLER | {\"photos\": \"p1\"}",
            "SELLER | {\"say\": \"ask.price\"}",
            "SELLER | [1]",
            "BOT | {\"text\": \"a\"}",
            "BOT | {\"say\": \"Salam, bu link: https://x.test\"}",
            "BOT | {\"say\": \"help\", \"card\": \"i1\"}",
            "BOT | {\"params\": {}}",
            "BOT | {\"say\": \"hello\", \"params\": {\"name\": {}}}",
            "BOT | {\"card\": \"i1\", \"values\": {\"name\": {}}}",
            "BOT | {\"card\": \"i1\", \"values\": {\"price\": \"abc\"}}",
            "BOT | {\"card\": \"i1\", \"photos\": [{}]}",
            "BOT | {\"news\": null}",
            "BOT | {\"resume\": {\"open\": []}}",
            "SELLER | {\"text\": \"a\\u0000b\"}"})
    void refusesAnythingElse(ChatSender sender, String content) {
        assertThatThrownBy(() -> ChatContent.message(sender, JSON.readTree(content)))
                .isInstanceOf(ApiException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{'open': []}", "{'at': 'x', 'sent': 0, 'open': []}",
            "{'at': '-4000-01-01T00:00:00Z', 'sent': 0, 'open': []}",
            "{'at': '2026-12-07T06:00:00Z', 'sent': 0, 'open': [null]}",
            "{'at': '2026-12-07T06:00:00Z', 'sent': 0, 'open': [{'name': {}, 'missing': []}]}",
            "{'at': '2026-12-07T06:00:00Z', 'sent': 0, 'open': [{'name': 'a'}]}",
            "{'at': '2026-12-07T06:00:00Z', 'sent': 0, 'open': [], 'question': {'say': {}}}"})
    void refusesASummaryThePagesCannotDraw(String stop) {
        assertThatThrownBy(() -> ChatContent.stop(json(stop))).isInstanceOf(ApiException.class);
    }

    @Test
    void refusesWhatIsTooLong() {
        assertThatThrownBy(() -> ChatContent.message(ChatSender.SELLER,
                json("{'text': '" + "a".repeat(ChatContent.MAX_TEXT + 1) + "'}"))).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> ChatContent.state(json("{'a': '" + "a".repeat(ChatContent.MAX_STATE) + "'}")))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> ChatContent.stop(json("{'open': 3}"))).isInstanceOf(ApiException.class);
    }

    @Test
    void countsSentAndUnfinishedProducts() {
        assertThat(ChatContent.sentCount(json("{'closing': {'count': 3}}"))).isEqualTo(3);
        assertThat(ChatContent.sentCount(json("{'say': 'help'}"))).isZero();
        assertThatThrownBy(() -> ChatContent.sentCount(json("{'closing': {'count': -1}}")))
                .isInstanceOf(ApiException.class);
        assertThat(ChatContent.unfinished(json("{'open': [{'name': 'a'}, {'name': 'b'}]}"))).isEqualTo(2);
        assertThat(ChatContent.state(null)).isNull();
    }
}
