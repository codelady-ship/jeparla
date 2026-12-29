package az.jeparla.admin.dto;

import az.jeparla.store.LegalType;
import az.jeparla.store.SellerKind;
import az.jeparla.store.Store;
import az.jeparla.store.StorePlan;
import az.jeparla.store.StoreStatus;
import az.jeparla.store.VideoSharing;
import az.jeparla.store.dto.StoreBranchDto;
import az.jeparla.store.dto.StoreDto;
import az.jeparla.store.dto.StoreDtos;
import az.jeparla.verification.CheckStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * A store in the admin panel (#40): marketplace status and the separate Jeparla Verified checks.
 *
 * @param ownerId      the owner account id, for an admin password-reset link (#491)
 * @param ownerEmailVerified whether the owner has a verified email; a phone-only seller needs an admin reset link
 * @param passwordChangedAt when the owner last set their password (#491); the password itself is never exposed
 * @param productCount the store's products that are not deleted, in any status (a real count: 0 means none)
 * @param whatsapp     the store's WhatsApp number, E.164
 * @param phone        the store's phone, E.164, or null
 * @param address      the street address the seller gave
 * @param geo          the map point the seller set (#116), or null: the admin opens it in a map and checks it
 *                     against the address
 * @param legalHoldAt  when an admin placed a legal hold on the store's evidence (#138, #249), or null; the reason
 *                     is read with GET /admin/stores/{id}/legal-hold
 * @param taxIdChangedAt when the seller last added, changed or removed the VOEN (#469), or null
 * @param taxIdBefore  the VOEN before the last change that was not confirmed at the time, or null (#478)
 * @param taxIdNeedsCheck the seller changed the VOEN and no admin has confirmed the new one
 * @param plan         FREE or PREMIUM (#397); the join date is {@code createdAt}
 * @param planEndsOn   the day the plan's period ends (Asia/Baku); nothing changes for the store by itself then
 * @param planRequestedAt when the seller asked for PREMIUM, while the request is open, or null
 * @param videoSharing whether videos of its pieces may be shared on Jeparla's pages (#611): TOLD, DECLINED, or null
 *                     when the seller was never told
 * @param contactName  the manager at the main address, or null (#474)
 * @param branches     the store's other addresses; public on its page
 */
@Schema(name = "AdminStore", requiredProperties = {
        "id", "slug", "name", "city", "sellerKind", "legalType", "taxId", "status", "sellerStatus", "documentsStatus",
        "ownerId", "ownerName", "ownerEmailVerified", "passwordChangedAt", "createdAt", "productCount", "whatsapp",
        "address", "geo", "plan", "planEndsOn"})
public record AdminStoreDto(long id, String slug, String name, String city, SellerKind sellerKind,
        LegalType legalType, @Schema(nullable = true) String taxId, StoreStatus status, String statusNote,
        CheckStatus sellerStatus, CheckStatus documentsStatus, long ownerId, String ownerName, String ownerContact,
        boolean ownerEmailVerified, Instant passwordChangedAt, Instant createdAt, Instant approvedAt,
        long productCount, String whatsapp, @Schema(nullable = true) String phone, String address,
        @Schema(nullable = true) StoreDto.GeoDto geo, @Schema(nullable = true) Instant legalHoldAt,
        StorePlan plan, LocalDate planEndsOn, @Schema(nullable = true) Instant planRequestedAt,
        @Schema(nullable = true) Instant taxIdChangedAt, @Schema(nullable = true) String taxIdBefore,
        boolean taxIdNeedsCheck, @Schema(nullable = true) VideoSharing videoSharing,
        @Schema(nullable = true) String contactName, List<StoreBranchDto> branches) {

    public static AdminStoreDto of(Store store, long productCount) {
        String contact = store.getOwner().getEmail() != null ? store.getOwner().getEmail() : store.getOwner().getPhone();
        return new AdminStoreDto(store.getId(), store.getSlug(), store.getName(), store.getCity(), store.getSellerKind(),
                store.getLegalType(), store.getTaxId(), store.getStatus(), store.getStatusNote(),
                store.getSellerStatus(), store.getDocumentsStatus(), store.getOwner().getId(), store.getOwner().getDisplayName(),
                contact, store.getOwner().isEmailVerified(), store.getOwner().getPasswordChangedAt(),
                store.getCreatedAt(), store.getApprovedAt(), productCount, store.getWhatsapp(), store.getPhone(),
                store.getAddress(), StoreDtos.geo(store), store.getLegalHoldAt(),
                store.getPlanPeriod().getPlan(), store.getPlanPeriod().getEndsOn(),
                store.getPlanPeriod().getRequestedAt(), store.getTaxIdChangedAt(),
                store.getTaxIdBefore(), store.needsTaxIdCheck(),
                store.getVideoSharing(), store.getContactName(),
                store.getBranches().stream().map(StoreBranchDto::of).toList());
    }
}
