package az.jeparla.product;

/**
 * An admin approved a product for the first time, so it is new in the catalog (#365). Published inside the decision
 * transaction; the buyers who like the store hear about it after the commit (once a day per store). A product
 * approved again after a return or a deactivation is not new and publishes nothing.
 */
public record ProductFirstPublished(long productId, long storeId) {
}
