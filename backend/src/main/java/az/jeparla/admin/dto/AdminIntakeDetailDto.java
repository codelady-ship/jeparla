package az.jeparla.admin.dto;

import az.jeparla.merchant.dto.DraftDtos.DraftDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.store.StoreStatus;
import az.jeparla.store.VideoSharing;
import az.jeparla.verification.CheckStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * The waiting uploads of one store, as the seller entered them.
 *
 * @param intake       the queue row, or null when nothing waits any more
 * @param products     at most 200, the longest waiting first
 * @param singlePhotos photos without a product, newest first, at most 300, with links that expire in 15 minutes
 * @param videoSharing whether videos of its pieces may be shared on Jeparla's pages (#611), or null when never told
 */
@Schema(name = "AdminIntakeDetail", requiredProperties = {"storeId", "storeName", "storeStatus", "sellerStatus",
        "products", "singlePhotos"})
public record AdminIntakeDetailDto(long storeId, String storeName, StoreStatus storeStatus, CheckStatus sellerStatus,
        @Schema(nullable = true) AdminIntakeDto intake, List<MerchantProductDto> products,
        List<DraftDto> singlePhotos, @Schema(nullable = true) VideoSharing videoSharing) {
}
