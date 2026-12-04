package az.jeparla.admin.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/** How much of the demo showcase (#320) is in the catalog: zero stores means it is not loaded. */
@Schema(name = "DemoShowcase", requiredProperties = {"stores", "products"})
public record DemoShowcaseDto(long stores, long products) {
}
