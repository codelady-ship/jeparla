package az.jeparla.contact.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Creates or replaces a question (#361).
 *
 * @param preciousOnly not asked about bijouterie
 * @param options all its answers in order; one without an id is new, one left out is taken away
 */
@Schema(name = "PromptRequest")
public record PromptRequest(
        @Positive Long categoryId,
        @NotNull @Valid Text title,
        @NotNull @Valid Reply reply,
        @NotNull Boolean sizeGuide,
        @NotNull Boolean preciousOnly,
        @NotNull @Min(0) @Max(100_000) Integer sortOrder,
        @NotNull Boolean active,
        @NotNull @Size(min = 2, max = 20) List<@NotNull @Valid Option> options) {

    @Schema(name = "PromptText")
    public record Text(@NotBlank @Size(max = 80) String az, @NotBlank @Size(max = 80) String en,
            @NotBlank @Size(max = 80) String ru) {
    }

    @Schema(name = "PromptReply")
    public record Reply(@NotNull @Size(max = 1000) String az, @NotNull @Size(max = 1000) String en,
            @NotNull @Size(max = 1000) String ru) {
    }

    @Schema(name = "PromptOption")
    public record Option(@Positive Long id, @NotNull @Valid Text label) {
    }
}
