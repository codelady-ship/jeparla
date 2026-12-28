package az.jeparla.promo.dto;

/** Visits of a store's page through shared links of one source ({@code store_referral_counts}, #100). */
public record PromoSourceDto(String source, long visits) {
}
