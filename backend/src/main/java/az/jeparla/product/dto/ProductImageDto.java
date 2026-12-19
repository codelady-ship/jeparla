package az.jeparla.product.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * {@code ProductImage} in frontend/src/types/api.ts.
 *
 * @param url         absolute URL in the public bucket, or a frontend path ({@code /demo/...}) for
 *                    demo images; never with a fragment
 * @param aiGenerated AI-generated or AI-edited images carry a visible label (CLAUDE.md, honesty)
 * @param onModel     the product shown on an AI model (an approved VIRTUAL_TRY_ON result, V68); left out when
 *                    false, so only these images are offered behind "Modeldə bax"
 * @param clipUrl     the 15 second MP4 clip made from this photo (V78); left out until it is ready
 */
@Schema(name = "ProductImage", requiredProperties = {"url", "alt", "width", "height", "aiGenerated"})
public record ProductImageDto(String url, LocalizedTextDto alt, int width, int height, boolean aiGenerated,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean onModel,
        @JsonInclude(JsonInclude.Include.NON_NULL) String clipUrl) {
}
