package az.jeparla.search.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * A product of a prepared store page (#646) that a search finds.
 *
 * @param store address of the page
 * @param ref   the product's number there
 */
@Schema(name = "FoundSample", requiredProperties = {"store", "ref"})
public record FoundSampleDto(String store, String ref) {
}
