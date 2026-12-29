package az.jeparla.promo.dto;

import java.util.List;

/**
 * Promo code customers of one store. Only {@code confirmed} (both sides) counts as a customer; the one-sided numbers
 * are shown next to it. {@code viaInfluencer} is the part of {@code confirmed} an influencer sent.
 *
 * <p>{@code contacts} are WhatsApp clicks on the store's products, whether or not it enters codes (#440): contacts, not
 * customers. {@code sources} are the shared links its visitors came through, most visits first.
 */
public record PromoReportRowDto(long storeId, String storeName, long confirmed, long storeOnly, long customerOnly,
        long viaInfluencer, long contacts, List<PromoSourceDto> sources) {

    public PromoReportRowDto {
        sources = List.copyOf(sources);
    }

}
