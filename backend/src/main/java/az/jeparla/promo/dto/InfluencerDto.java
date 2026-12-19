package az.jeparla.promo.dto;

/** An influencer's code; {@code confirmed} counts the sales both sides confirmed. */
public record InfluencerDto(long id, String name, String code, boolean active, long confirmed) {
}
