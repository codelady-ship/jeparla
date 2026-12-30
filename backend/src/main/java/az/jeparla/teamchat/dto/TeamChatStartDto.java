package az.jeparla.teamchat.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/** The conversation a guest started and its key. The key is answered once; the site keeps it in an HttpOnly cookie. */
@Schema(name = "TeamChatStart", requiredProperties = {"key", "chat"})
public record TeamChatStartDto(String key, TeamChatDto chat) {

    /** Never in a log. */
    @Override
    public String toString() {
        return "TeamChatStartDto[]";
    }
}
