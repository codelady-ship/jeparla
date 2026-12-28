package az.jeparla.chat;

import az.jeparla.common.error.ApiException;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * What may be kept of a chat (#632). The browser writes the JSON, so its shape and size are checked here: only known
 * fields, bot lines as keys and never as text, and long numbers (phones, tax and card numbers) in what the seller
 * wrote are masked again. What is drawn has the shape the pages expect: one seller's JSON must not break the list of
 * all chats for the admins. The chat has no password field; the sign-up chat, which has one, is never sent.
 */
final class ChatContent {

    static final int MAX_MESSAGE = 6_000;
    static final int MAX_STATE = 300_000;
    static final int MAX_STOP = 30_000;
    static final int MAX_TEXT = 1_000;
    static final int MAX_PHOTOS = 30;
    static final int MAX_SENT = 1_000;
    static final int MAX_OPEN = 300;

    private static final Set<String> SELLER_FIELDS = Set.of("text", "photos");
    private static final Set<String> BOT_FIELDS = Set.of("say", "params", "photo", "card", "values", "photos", "list",
            "closing", "news", "resume");
    /** One of these says what kind of bot message it is. */
    private static final Set<String> BOT_KINDS = Set.of("say", "card", "list", "closing", "news", "resume");
    private static final Pattern KEY = Pattern.compile("[A-Za-z][A-Za-z.]{0,59}");
    private static final Pattern LONG_NUMBER = Pattern.compile("\\+?\\d(?:[\\s()-]{0,3}\\d){8,}");

    private static final Pattern NUMBER = Pattern.compile("\\d{1,12}(?:\\.\\d{1,6})?");
    private static final Instant FIRST = Instant.parse("1970-01-01T00:00:00Z");
    private static final Instant LAST = Instant.parse("9999-01-01T00:00:00Z");

    private ChatContent() {
    }

    /** {@code content} as it is kept; 400 {@code chat.message} when it is not a chat message. */
    static String message(ChatSender sender, JsonNode content) {
        if (!(content instanceof ObjectNode given)) {
            throw invalid();
        }
        ObjectNode kept = given.deepCopy();
        boolean seller = sender == ChatSender.SELLER;
        for (Map.Entry<String, JsonNode> field : given.properties()) {
            if (!(seller ? SELLER_FIELDS : BOT_FIELDS).contains(field.getKey())) {
                throw invalid();
            }
        }
        JsonNode photos = given.path("photos");
        if (!photos.isMissingNode()) {
            require(photos.isArray() && photos.size() <= MAX_PHOTOS);
            photos.forEach(photo -> require(photo.isString()));
        }
        if (seller) {
            JsonNode text = given.path("text");
            if (text.isMissingNode() ? photos.isEmpty() : !text.isString()) {
                throw invalid();
            }
            if (text.isString()) {
                String said = text.stringValue();
                if (said.length() > MAX_TEXT) {
                    throw invalid();
                }
                kept.put("text", LONG_NUMBER.matcher(said).replaceAll("***"));
            }
        } else {
            require(BOT_KINDS.stream().filter(given::has).count() == 1);
            requireBot(given);
        }
        return checked(kept, MAX_MESSAGE);
    }

    /** Products a "sent to review" line is about; 0 for every other message. */
    static int sentCount(JsonNode content) {
        if (!content.has("closing")) {
            return 0;
        }
        JsonNode count = content.path("closing").path("count");
        if (!count.isInt() || count.intValue() < 0 || count.intValue() > MAX_SENT) {
            throw invalid();
        }
        return count.intValue();
    }

    /** The saved state, or null when none was sent. */
    static String state(JsonNode state) {
        return optional(state, MAX_STATE);
    }

    /** The summary of where the chat stopped, or null. */
    static String stop(JsonNode stop) {
        String kept = optional(stop, MAX_STOP);
        if (kept != null) {
            requireStop(stop);
        }
        return kept;
    }

    static int unfinished(JsonNode stop) {
        return stop == null ? 0 : stop.path("open").size();
    }

    private static void requireBot(JsonNode content) {
        if (content.has("say")) {
            requireLine(content);
        }
        if (content.has("card")) {
            require(content.path("card").isString());
        }
        JsonNode values = content.path("values");
        if (!values.isMissingNode()) {
            require(values.isObject());
            values.forEach(value -> require(value.isString()));
            for (String number : Set.of("price", "weight")) {
                String value = values.path(number).asString("");
                require(value.isEmpty() || NUMBER.matcher(value).matches());
            }
        }
        for (String kind : Set.of("list", "closing", "news")) {
            if (content.has(kind)) {
                requireFlat(content.path(kind));
            }
        }
        if (content.has("resume")) {
            requireStop(content.path("resume"));
        }
    }

    /** The key of a text, its parameters and maybe a photo. */
    private static void requireLine(JsonNode line) {
        JsonNode say = line.path("say");
        require(say.isString() && KEY.matcher(say.stringValue()).matches());
        if (line.has("params")) {
            requireFlat(line.path("params"));
        }
        require(!line.has("photo") || line.path("photo").isString());
    }

    private static void requireStop(JsonNode stop) {
        require(stop.isObject() && isTime(stop.path("at")) && stop.path("sent").isInt());
        JsonNode open = stop.path("open");
        require(open.isArray() && open.size() <= MAX_OPEN);
        for (JsonNode item : open) {
            JsonNode missing = item.path("missing");
            require(item.path("name").isString() && missing.isArray());
            missing.forEach(field -> require(field.isString() && KEY.matcher(field.stringValue()).matches()));
        }
        JsonNode question = stop.path("question");
        if (!question.isMissingNode() && !question.isNull()) {
            requireLine(question);
        }
    }

    private static void requireFlat(JsonNode node) {
        require(node.isObject());
        node.forEach(value -> require(value.isValueNode()));
    }

    /** A time every browser can read: outside these years its text has another form. */
    private static boolean isTime(JsonNode node) {
        try {
            return node.isString() && inRange(Instant.parse(node.stringValue()));
        } catch (DateTimeParseException e) {
            return false;
        }
    }

    static boolean inRange(Instant at) {
        return !at.isBefore(FIRST) && at.isBefore(LAST);
    }

    private static void require(boolean valid) {
        if (!valid) {
            throw invalid();
        }
    }

    private static String optional(JsonNode node, int max) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (!node.isObject()) {
            throw invalid();
        }
        return checked(node, max);
    }

    private static String checked(JsonNode node, int max) {
        String json = node.toString();
        // PostgreSQL has no NUL character in jsonb.
        if (json.length() > max || json.contains("\\u0000")) {
            throw invalid();
        }
        return json;
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "chat.message");
    }
}
