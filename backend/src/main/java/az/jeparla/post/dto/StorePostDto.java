package az.jeparla.post.dto;

import az.jeparla.post.StorePostMediaType;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * A store post (#349), the same on the public store page and in the cabinet ({@code StorePost} in
 * frontend/src/types/api.ts).
 *
 * @param caption     null when the post has none
 * @param aiGenerated shown with a visible "AI" label (CLAUDE.md, honesty)
 * @param media       photos in display order, or the one video
 */
@Schema(name = "StorePost", requiredProperties = {"id", "mediaType", "caption", "aiGenerated", "createdAt", "media"})
public record StorePostDto(
        long id,
        StorePostMediaType mediaType,
        @Schema(nullable = true) String caption,
        boolean aiGenerated,
        @Schema(format = "date-time") String createdAt,
        List<StorePostMediaDto> media) {
}
