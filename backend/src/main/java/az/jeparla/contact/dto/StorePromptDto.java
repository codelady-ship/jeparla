package az.jeparla.contact.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * A question in the seller's cabinet (#361): how often each answer was sent to the store and the store's own reply.
 *
 * @param clicks     answers to it, all together
 * @param reply      the store's own text; null when it uses the suggestion
 * @param suggestion a ready answer the store can start from
 */
@Schema(name = "StorePrompt", requiredProperties = {"id", "title", "clicks", "answers", "suggestion", "reply"})
public record StorePromptDto(long id, LocalizedTextDto title, long clicks, List<Answer> answers,
        LocalizedTextDto suggestion, @Schema(nullable = true) String reply) {

    @Schema(name = "StorePromptAnswer", requiredProperties = {"label", "clicks"})
    public record Answer(LocalizedTextDto label, long clicks) {
    }
}
