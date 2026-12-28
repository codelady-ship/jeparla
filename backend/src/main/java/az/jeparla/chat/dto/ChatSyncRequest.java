package az.jeparla.chat.dto;

import az.jeparla.chat.ChatSender;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * What the browser has to save.
 *
 * @param storeId     whose chat the browser holds; never decides ownership, a chat of another store is refused
 * @param device      the open page; its own earlier save is not a conflict
 * @param baseVersion the version the state is based on
 * @param messages    new messages, oldest first; one that is kept already is skipped
 * @param state       where the chat stands, without its messages; null when only messages are sent
 * @param stop        the summary of where the chat stopped, or null
 */
@Schema(name = "ChatSyncRequest")
public record ChatSyncRequest(@NotNull Long storeId, @NotNull UUID device, @NotNull @PositiveOrZero Long baseVersion,
        @NotNull @Size(max = MAX_MESSAGES) List<@NotNull @Valid Message> messages,
        @Schema(type = "object", nullable = true) JsonNode state,
        @Schema(type = "object", nullable = true) JsonNode stop) {

    /** Messages in one request. */
    public static final int MAX_MESSAGES = 50;

    /** One new message; {@code id} is made by the browser and is unique in the store. */
    @Schema(name = "ChatSyncMessage")
    public record Message(@NotNull UUID id, @NotNull Instant at, @NotNull ChatSender from,
            @NotNull @Schema(type = "object") JsonNode content) {
    }
}
