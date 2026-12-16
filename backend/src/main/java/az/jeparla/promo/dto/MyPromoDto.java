package az.jeparla.promo.dto;

import java.util.List;

/**
 * The signed-in customer's promo code.
 *
 * @param code   null until the customer asked for one
 * @param use    null while the code is unused
 * @param stores the stores where it can be used; empty once it is used
 */
public record MyPromoDto(String code, PromoUseDto use, List<PromoStoreDto> stores) {
}
