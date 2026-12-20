package az.jeparla.promo.dto;

/** A store that takes promo codes, with the discount it set. */
public record PromoStoreDto(long id, String name, String slug, int percent) {
}
