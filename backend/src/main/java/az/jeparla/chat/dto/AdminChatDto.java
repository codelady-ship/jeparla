package az.jeparla.chat.dto;

import az.jeparla.store.StoreStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import tools.jackson.databind.JsonNode;

/**
 * A store that wrote in its chat.
 *
 * @param lastAt     when the seller last wrote
 * @param lastText   the seller's last text, null when only photos were sent
 * @param messages   kept messages of both sides
 * @param sent       products sent to review from the chat
 * @param unfinished products that still wait in the chat
 * @param stop       the summary of where the chat stopped, or null
 */
@Schema(name = "AdminChat", requiredProperties = {"storeId", "storeName", "storeStatus", "lastAt", "messages", "sent",
        "unfinished"})
public record AdminChatDto(long storeId, String storeName, StoreStatus storeStatus, Instant lastAt, String lastText,
        long messages, long sent, int unfinished, @Schema(type = "object", nullable = true) JsonNode stop) {
}
