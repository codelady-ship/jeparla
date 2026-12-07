package az.jeparla.post.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * One file of a store post (#349).
 *
 * @param durationMs only for a video
 * @param posterUrl  the frame shown before a video plays; null for a photo or a video without one
 */
@Schema(name = "StorePostMedia", requiredProperties = {"id", "url", "contentType", "width", "height", "sizeBytes",
        "durationMs", "posterUrl"})
public record StorePostMediaDto(
        long id,
        String url,
        @Schema(example = "video/mp4") String contentType,
        int width,
        int height,
        long sizeBytes,
        @Schema(nullable = true) Integer durationMs,
        @Schema(nullable = true) String posterUrl) {
}
