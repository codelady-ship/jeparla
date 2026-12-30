package az.jeparla.store.dto;

import az.jeparla.common.dto.Decimal;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerCode;
import az.jeparla.store.Store;
import az.jeparla.verification.CheckStatus;
import az.jeparla.verification.dto.VerificationDto;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/** Store entity to public DTOs. The logo URL is built by the caller ({@code ImageUrls}). */
public final class StoreDtos {

    private static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    private StoreDtos() {
    }

    /** What the store's listed products are made of: bijouterie materials (#639) or, in a PRECIOUS store, metals (#741). */
    public record MadeOf(List<FashionMaterial> materials, List<Metal> metals) {
    }

    /** Store checks: seller and documents; expertise is a product check, so NONE on a store. */
    public static VerificationDto verification(Store store) {
        return new VerificationDto(store.getSellerStatus(), store.getDocumentsStatus(), CheckStatus.NONE);
    }

    public static StoreSummaryDto summary(Store store, String logoUrl, long productCount,
            MadeOf made) {
        return summary(store, logoUrl, productCount, made, null);
    }

    /** A store card with its distance from the buyer ({@code ?near=}, #116); null distance leaves the key out. */
    public static StoreSummaryDto summary(Store store, String logoUrl, long productCount,
            MadeOf made, BigDecimal distanceKm) {
        return new StoreSummaryDto(store.getId(), store.getSlug(), store.getName(), store.getCity(), logoUrl,
                verification(store), productCount, store.getSellerKind(), orEmpty(store.getOpeningHours()), geo(store),
                distanceKm == null ? null : distanceKm.toPlainString(), JewelerServicesDto.of(store), made.materials(),
                made.metals(), store.getBranchCities());
    }

    public static StoreDto detail(Store store, String logoUrl, long productCount, MadeOf made) {
        return new StoreDto(store.getId(), store.getSlug(), store.getName(), store.getCity(), logoUrl,
                verification(store), productCount, store.getSellerKind(), LocalizedTextDto.of(store.getDescription()), store.getAddress(),
                store.getWhatsapp(), orEmpty(store.getPhone()), orEmpty(store.getOpeningHours()), geo(store),
                store.getCreatedAt().toString(), codeAcceptedOn(store), store.getServices(),
                store.getReturnPolicy(), MadeToOrderDto.of(store), seller(store), store.getInstagram(),
                JewelerServicesDto.of(store), store.getContactName(),
                store.getBranches().stream().map(StoreBranchDto::of).toList(), made.materials(), made.metals());
    }

    /** The seller's legal identity (ET 5.3, #249), only when the seller gave the registered name. */
    static StoreDto.SellerIdentityDto seller(Store store) {
        return store.getLegalName() == null ? null
                : new StoreDto.SellerIdentityDto(store.getLegalName(), store.getLegalType(), store.getTaxId());
    }

    /** The store's public map point (#116), or null while the seller has not set it. */
    public static StoreDto.GeoDto geo(Store store) {
        return store.getLatitude() == null || store.getLongitude() == null ? null
                : new StoreDto.GeoDto(Decimal.of(store.getLatitude()), Decimal.of(store.getLongitude()));
    }

    /** The acceptance day in Baku while it is valid (#107), else null. */
    private static String codeAcceptedOn(Store store) {
        if (!SellerCode.isAccepted(store, Instant.now())) {
            return null;
        }
        return LocalDate.ofInstant(store.getCodeAcceptedAt(), BAKU).toString();
    }

    private static String orEmpty(String value) {
        return value == null ? "" : value;
    }
}
