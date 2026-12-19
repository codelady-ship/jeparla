package az.jeparla.admin.dto;

import az.jeparla.merchant.dto.DraftDtos.DraftDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.store.StoreStatus;
import az.jeparla.verification.CheckStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * The waiting uploads of one store, as the seller entered them.
 *
 * @param intake       the queue row, or null when nothing waits any more
 * @param products     at most 200, the longest waiting first
 * @param singlePhotos photos without a product, newest first, at most 300, with links that expire in 15 minutes
 */
@Schema(name = "AdminIntakeDetail", requiredProperties = {"storeId", "storeName", "storeStatus", "sellerStatus",
        "products", "singlePhotos"})
public record AdminIntakeDetailDto(long storeId, String storeName, StoreStatus storeStatus, CheckStatus sellerStatus,
        @Schema(nullable = true) AdminIntakeDto intake, List<MerchantProductDto> products,
        List<DraftDto> singlePhotos) {
}
