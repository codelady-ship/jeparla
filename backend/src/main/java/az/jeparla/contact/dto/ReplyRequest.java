package az.jeparla.contact.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The store's own reply (#361); an empty one brings the suggestion back. */
public record ReplyRequest(@NotNull @Size(max = 1000) String reply) {
}
