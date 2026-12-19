package az.jeparla.promo.dto;

import java.util.List;

/** The store's promo settings ({@code percent} null before the first save) and its last 100 uses, newest first. */
public record MerchantPromoDto(Integer percent, boolean enabled, List<MerchantPromoUseDto> uses) {
}
