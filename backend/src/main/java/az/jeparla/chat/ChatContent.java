package az.jeparla.chat;

import az.jeparla.common.error.ApiException;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * What may be kept of a chat (#632). The browser writes the JSON, so its shape and size are checked here: only known
 * fields, bot lines as keys and never as text, and long numbers (phones, tax and card numbers) in what the seller
 * wrote are masked again. The chat has no password field; the sign-up chat, which has one, is never sent.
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
        if (!photos.isMissingNode() && (!photos.isArray() || photos.size() > MAX_PHOTOS)) {
            throw invalid();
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
            JsonNode say = given.path("say");
            if (BOT_KINDS.stream().filter(given::has).count() != 1
                    || given.has("say") && !(say.isString() && KEY.matcher(say.stringValue()).matches())) {
                throw invalid();
            }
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
        if (kept != null && (!stop.path("open").isArray() || stop.path("open").size() > MAX_OPEN)) {
            throw invalid();
        }
        return kept;
    }

    static int unfinished(JsonNode stop) {
        return stop == null ? 0 : stop.path("open").size();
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
