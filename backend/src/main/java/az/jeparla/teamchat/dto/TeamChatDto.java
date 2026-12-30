package az.jeparla.teamchat.dto;

import az.jeparla.teamchat.TeamChatStatus;
import az.jeparla.teamchat.TeamChatWriter;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * The writer's own conversation.
 *
 * @param writer   how the team sees who writes; GUEST with no {@code name} has to give a name and a contact first
 * @param name     the guest's name, or null
 * @param status   null before the first message
 * @param messages the oldest first
 * @param hasOlder whether there are messages before these
 * @param unread   answers of the team not seen yet
 * @param guestUnread the same for the conversation this browser started without an account, told only to a signed-in
 *                    writer who opens the chat; null when there is none
 */
@Schema(name = "TeamChat", requiredProperties = {"writer", "messages", "hasOlder", "unread"})
public record TeamChatDto(TeamChatWriter writer, String name, TeamChatStatus status, List<TeamMessageDto> messages,
        boolean hasOlder, int unread, Integer guestUnread) {
}
