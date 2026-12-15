package az.jeparla.pricing;

/** Why a variant price changed: the seller's edit, a new metal quote, an admin, or a campaign (#360). */
public enum PriceChangeReason {
    MERCHANT,
    METAL_PRICE,
    ADMIN,
    CAMPAIGN
}
