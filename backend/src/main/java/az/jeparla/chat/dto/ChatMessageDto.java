package az.jeparla.chat.dto;

import az.jeparla.chat.ChatSender;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * One kept message.
 *
 * @param seq     place in the chat for loading what came before it
 * @param id      the id the browser gave it
 * @param content the seller's text and photo keys, or the key and parameters of a bot line
 */
@Schema(name = "ChatMessage", requiredProperties = {"seq", "id", "at", "from", "content"})
public record ChatMessageDto(long seq, UUID id, Instant at, ChatSender from,
        @Schema(type = "object") JsonNode content) {
}
