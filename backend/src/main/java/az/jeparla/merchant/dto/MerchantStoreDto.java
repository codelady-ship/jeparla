package az.jeparla.merchant.dto;

import az.jeparla.store.LegalType;
import az.jeparla.store.SellerCode;
import az.jeparla.store.SellerKind;
import az.jeparla.store.Store;
import az.jeparla.store.StorePlan;
import az.jeparla.store.StoreServiceKind;
import az.jeparla.store.StoreStatus;
import az.jeparla.store.VideoSharing;
import az.jeparla.store.dto.MadeToOrderDto;
import az.jeparla.store.dto.StoreDto;
import az.jeparla.store.dto.StoreDtos;
import az.jeparla.verification.CheckStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * The seller's own store ({@code MerchantStore} in frontend/src/types/merchant.ts, plus status fields the
 * cabinet shows). {@code description} is the Azerbaijani text the seller writes.
 *
 * @param status          marketplace status decided by an admin (PENDING until approved)
 * @param statusNote      reason of the last reject or block, or null; also null for a suspension under review (#539),
 *                        whose note is internal
 * @param documentsStatus always NONE for a FASHION store (#128)
 * @param codeVersion     the seller code of conduct version the store has to accept (#107)
 * @param codeAcceptedAt  when the store last accepted the current version, or null
 * @param codeValidUntil  when that acceptance runs out (a year later); after it, or when null, products cannot
 *                        go to review until the seller accepts again
 * @param geo             the saved map point for "near me" (#116), or null; set from a map link or coordinates
 * @param splitLaborMarkup the product page shows labor and markup as two lines (#104); false: one line
 * @param madeToOrder     made to order as the store declares it (#108), or null when not declared
 * @param legalName       the registered name for the store page (ET 5.3, #249), empty when not provided
 * @param guideDismissed  the seller closed the cabinet's first-visit guide (#301), on any device
 * @param instagram       the store's Instagram handle without "@" (#349), empty when none
 * @param jewelerServices what the store buys and repairs and the public repair contact (V81)
 * @param plan            FREE or PREMIUM (#397), set by an admin
 * @param planEndsOn      the day the plan's period ends (Asia/Baku); nothing is hidden or charged then
 * @param planRequestedAt when the seller asked for PREMIUM, while the request is open, or null
 * @param videoSharing    the seller's answer about videos on Jeparla's pages (#611), or null when never told
 */
@Schema(name = "MerchantStore")
public record MerchantStoreDto(
        long id,
        String slug,
        String name,
        String city,
        String address,
        String whatsapp,
        @Schema(nullable = true) String phone,
        String social,
        String description,
        String openingHours,
        LegalType legalType,
        @Schema(nullable = true) String taxId,
        SellerKind sellerKind,
        StoreStatus status,
        @Schema(nullable = true) String statusNote,
        CheckStatus sellerStatus,
        CheckStatus documentsStatus,
        int codeVersion,
        @Schema(nullable = true, format = "date-time") String codeAcceptedAt,
        @Schema(nullable = true, format = "date-time") String codeValidUntil,
        @Schema(nullable = true) StoreDto.GeoDto geo,
        boolean splitLaborMarkup,
        List<StoreServiceKind> services,
        String returnPolicy,
        @Schema(nullable = true) MadeToOrderDto madeToOrder,
        String legalName,
        boolean guideDismissed,
        String instagram,
        JewelerServicesForm jewelerServices,
        String contactName,
        List<StoreBranchForm> branches,
        StorePlan plan,
        LocalDate planEndsOn, @Schema(nullable = true) Instant planRequestedAt,
        @Schema(nullable = true) VideoSharing videoSharing) {

    public static MerchantStoreDto of(Store store) {
        Instant validUntil = SellerCode.validUntil(store);
        return new MerchantStoreDto(store.getId(), store.getSlug(), store.getName(), store.getCity(),
                store.getAddress(), store.getWhatsapp(), store.getPhone(), nullToEmpty(store.getSocial()),
                store.getDescription() == null ? "" : nullToEmpty(store.getDescription().az()),
                nullToEmpty(store.getOpeningHours()), store.getLegalType(), store.getTaxId(), store.getSellerKind(),
                store.getStatus(), store.getSellerStatusNote(), store.getSellerStatus(), store.getDocumentsStatus(),
                SellerCode.CURRENT_VERSION, acceptedAt(store), validUntil == null ? null : validUntil.toString(),
                StoreDtos.geo(store), store.isSplitLaborMarkup(), store.getServices(),
                nullToEmpty(store.getReturnPolicy()), MadeToOrderDto.of(store), nullToEmpty(store.getLegalName()),
                store.getGuideDismissedAt() != null, nullToEmpty(store.getInstagram()),
                JewelerServicesForm.of(store), nullToEmpty(store.getContactName()),
                store.getBranches().stream().map(StoreBranchForm::of).toList(),
                store.getPlanPeriod().getPlan(), store.getPlanPeriod().getEndsOn(),
                store.getPlanPeriod().getRequestedAt(), store.getVideoSharing());
    }

    private static String acceptedAt(Store store) {
        return SellerCode.validUntil(store) == null ? null : store.getCodeAcceptedAt().toString();
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }
}
