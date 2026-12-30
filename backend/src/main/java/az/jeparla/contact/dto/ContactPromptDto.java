package az.jeparla.contact.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/** A question the buyer answers by choosing (#361). */
@Schema(name = "ContactPrompt", requiredProperties = {"id", "title", "sizeGuide", "options"})
public record ContactPromptDto(long id, LocalizedTextDto title,
        @Schema(description = "Link the size guide under it") boolean sizeGuide, List<Option> options) {

    @Schema(name = "ContactPromptOption", requiredProperties = {"id", "label"})
    public record Option(long id, LocalizedTextDto label) {
    }
}
