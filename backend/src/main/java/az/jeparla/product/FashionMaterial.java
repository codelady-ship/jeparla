package az.jeparla.product;

import java.util.Collections;
import java.util.EnumSet;
import java.util.Set;

/** Main material of a FASHION product (#128). Values of the {@code products_material} CHECK (V13, V99). */
public enum FashionMaterial {
    BEADS,
    STAINLESS_STEEL,
    TITANIUM,
    TUNGSTEN,
    ALUMINIUM,
    COPPER,
    BRASS,
    METAL_ALLOY,
    SILVER_PLATED,
    GOLD_PLATED,
    LEATHER,
    TEXTILE,
    WOOD,
    GLASS,
    CERAMIC,
    RESIN,
    NATURAL_STONE,
    OTHER;

    /** Metals and plated metals: their name can stand in for the bijouterie label (#592). */
    public static final Set<FashionMaterial> METALS =
            Collections.unmodifiableSet(EnumSet.range(STAINLESS_STEEL, GOLD_PLATED));

    public boolean isMetal() {
        return METALS.contains(this);
    }
}
