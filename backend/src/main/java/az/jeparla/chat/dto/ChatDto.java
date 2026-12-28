package az.jeparla.chat.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import tools.jackson.databind.JsonNode;

/**
 * The seller's own chat as it opens.
 *
 * @param version  of the saved state, 0 before the first save
 * @param state    where the chat stopped, without its messages; null before the first save
 * @param messages since the last day (Asia/Baku) on which the seller wrote, oldest first
 * @param hasOlder earlier messages are kept
 */
@Schema(name = "Chat", requiredProperties = {"version", "messages", "hasOlder"})
public record ChatDto(long version, @Schema(type = "object", nullable = true) JsonNode state,
        List<ChatMessageDto> messages, boolean hasOlder) {
}
