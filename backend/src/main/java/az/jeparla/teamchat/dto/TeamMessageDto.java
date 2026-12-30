package az.jeparla.teamchat.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.teamchat.TeamChatSender;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/**
 * One message, plain text.
 *
 * @param seq     place in the conversation
 * @param id      the id the browser gave it
 * @param product the product it is about, or null
 */
@Schema(name = "TeamMessage", requiredProperties = {"seq", "id", "at", "from", "text"})
public record TeamMessageDto(long seq, UUID id, Instant at, TeamChatSender from, String text, Product product) {

    @Schema(name = "TeamMessageProduct")
    public record Product(String slug, LocalizedTextDto name) {
    }
}
