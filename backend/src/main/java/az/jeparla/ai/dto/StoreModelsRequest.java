package az.jeparla.ai.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * The store's AI models (#496), in order: any number (#582), each an active library model with a reference photo,
 * so the library is the limit; the size here only bounds the request. An empty list clears the choice.
 */
public record StoreModelsRequest(@NotNull @Size(max = 500) List<@NotNull Long> modelIds) {
}
