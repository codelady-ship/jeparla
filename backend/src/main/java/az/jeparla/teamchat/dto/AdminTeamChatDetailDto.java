package az.jeparla.teamchat.dto;

import az.jeparla.common.dto.PageDto;
import io.swagger.v3.oas.annotations.media.Schema;

/** One conversation from its first message on. */
@Schema(name = "AdminTeamChatDetail", requiredProperties = {"chat", "messages"})
public record AdminTeamChatDetailDto(AdminTeamChatDto chat, PageDto<TeamMessageDto> messages) {
}
