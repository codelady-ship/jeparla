package az.jeparla.teamchat.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * A guest's first message.
 *
 * @param contact a phone number or an email address
 */
public record TeamChatStartRequest(@NotBlank @Size(max = 80) String name, @NotBlank @Size(max = 254) String contact,
        @NotNull @Valid TeamMessageRequest message) {
}
