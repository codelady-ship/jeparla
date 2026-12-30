package az.jeparla.product.dto;

import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import io.swagger.v3.oas.annotations.media.Schema;

/**
 * Listed products of one metal or of one bijouterie material (#640, {@code MaterialCount} in
 * frontend/src/types/api.ts). Exactly one of the two is set: a gold-plated piece is counted under its material,
 * never under gold.
 */
@Schema(name = "MaterialCount", requiredProperties = {"metal", "material", "productCount"})
public record MaterialCountDto(@Schema(nullable = true) Metal metal, @Schema(nullable = true) FashionMaterial material,
        long productCount) {
}
