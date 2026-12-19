package az.jeparla.merchant.dto;

import az.jeparla.clip.ClipStatus;
import az.jeparla.common.dto.LocalizedTextDto;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * A product photo in the cabinet; the first one (lowest {@code sortOrder}) is the cover.
 *
 * @param clipStatus the clip made from the photo (V78), or null while automatic clips are off
 * @param clipUrl    the clip once it is READY, or null
 */
@Schema(name = "MerchantImage")
public record MerchantImageDto(long id, String url, LocalizedTextDto alt, int width, int height, String contentType,
        long sizeBytes, boolean aiGenerated, int sortOrder, @Schema(nullable = true) ClipStatus clipStatus,
        @Schema(nullable = true) String clipUrl) {
}
