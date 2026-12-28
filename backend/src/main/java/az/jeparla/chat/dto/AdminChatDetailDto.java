package az.jeparla.chat.dto;

import az.jeparla.common.dto.PageDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;

/**
 * One chat as an admin reads it.
 *
 * @param messages from the first message on
 * @param photos   15-minute links of the photos that are still private drafts, by photo key
 */
@Schema(name = "AdminChatDetail", requiredProperties = {"chat", "messages", "photos"})
public record AdminChatDetailDto(AdminChatDto chat, PageDto<ChatMessageDto> messages, Map<String, String> photos) {
}
