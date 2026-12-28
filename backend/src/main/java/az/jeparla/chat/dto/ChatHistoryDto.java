package az.jeparla.chat.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/** Earlier messages, oldest first, and whether there are even earlier ones. */
@Schema(name = "ChatHistory", requiredProperties = {"messages", "hasOlder"})
public record ChatHistoryDto(List<ChatMessageDto> messages, boolean hasOlder) {
}
