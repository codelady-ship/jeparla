package az.jeparla.teamchat.dto;

import az.jeparla.teamchat.TeamChatSender;
import az.jeparla.teamchat.TeamChatStatus;
import az.jeparla.teamchat.TeamChatWriter;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * A conversation in the admin's list.
 *
 * @param name    the store, the account or what the guest typed
 * @param contact phone number or email address; a guest's is not confirmed
 * @param storeId the writer's store, or null
 * @param waiting nobody has answered the last message
 */
@Schema(name = "AdminTeamChat", requiredProperties = {"id", "writer", "name", "status", "waiting", "lastAt", "lastText",
        "lastFrom", "messages"})
public record AdminTeamChatDto(long id, TeamChatWriter writer, String name, String contact, Long storeId,
        TeamChatStatus status, boolean waiting, Instant lastAt, String lastText, TeamChatSender lastFrom,
        long messages) {
}
