package az.jeparla.product.dto;

import az.jeparla.common.storage.ImageUrls;
import az.jeparla.product.Product;
import az.jeparla.product.ProductVideo;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * {@code ProductVideo} in frontend/src/types/api.ts: the short clip of a product (#117). The page loads the file
 * only after the buyer presses play; the poster is the cover photo.
 *
 * @param url         absolute URL in the public bucket, or a frontend path ({@code /demo/...}) for the demo clip
 * @param contentType {@code video/mp4} (H.264) or {@code video/webm}
 * @param aiGenerated an AI-generated or AI-edited video carries a visible label (CLAUDE.md, honesty)
 * @param fromPhotos  made by the API from the photos of the product (#516), not filmed; left out when false
 */
@Schema(name = "ProductVideo", requiredProperties = {"url", "contentType", "durationMs", "width", "height",
        "aiGenerated"})
public record ProductVideoDto(String url, String contentType, int durationMs, int width, int height,
        boolean aiGenerated, @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean fromPhotos) {

    /** The uploaded video of {@code product}, else the clip made from its photos, or null when it has neither. */
    public static ProductVideoDto of(Product product, ImageUrls urls) {
        return product.getVideo().map(video -> of(video, false, urls))
                .or(() -> product.getClip().map(clip -> of(clip, true, urls)))
                .orElse(null);
    }

    private static ProductVideoDto of(ProductVideo video, boolean fromPhotos, ImageUrls urls) {
        return new ProductVideoDto(urls.url(video.storageKey()), video.contentType(), video.durationMs(),
                video.width(), video.height(), video.aiGenerated(), fromPhotos);
    }
}
