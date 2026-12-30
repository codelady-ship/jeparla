package az.jeparla.teamchat.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/**
 * One message.
 *
 * @param id      made by the browser: the same one again is written once
 * @param product slug of the product it is about, or null; one that is not on the site is left out
 */
public record TeamMessageRequest(@NotNull UUID id, @NotBlank @Size(max = 2000) String text,
        @Size(max = 200) String product) {
}
