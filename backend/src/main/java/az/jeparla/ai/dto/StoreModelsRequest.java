package az.jeparla.ai.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * The store's AI models (#496), in order: at most two, each an active library model with a reference photo. An
 * empty list clears the choice.
 */
public record StoreModelsRequest(@NotNull @Size(max = 2) List<@NotNull Long> modelIds) {
}
