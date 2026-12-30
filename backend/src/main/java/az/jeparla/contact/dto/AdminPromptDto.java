package az.jeparla.contact.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/** A question as the admin edits it (#361), hidden ones too. {@code categoryId} null: for every product. */
@Schema(name = "AdminPrompt", requiredProperties = {"id", "categoryId", "title", "reply", "sizeGuide",
        "preciousOnly", "sortOrder", "active", "options"})
public record AdminPromptDto(long id, @Schema(nullable = true) Long categoryId, LocalizedTextDto title,
        LocalizedTextDto reply, boolean sizeGuide, boolean preciousOnly, int sortOrder, boolean active,
        List<ContactPromptDto.Option> options) {
}
