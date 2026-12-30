package az.jeparla.teamchat.dto;

import az.jeparla.common.dto.PageDto;
import io.swagger.v3.oas.annotations.media.Schema;

/** @param waiting unanswered conversations in all, whatever the filter */
@Schema(name = "AdminTeamChatList", requiredProperties = {"waiting", "chats"})
public record AdminTeamChatListDto(long waiting, PageDto<AdminTeamChatDto> chats) {
}
