package az.jeparla.admin.dto;

import az.jeparla.intake.IntakeStore.Waiting;
import az.jeparla.store.StoreStatus;
import az.jeparla.verification.CheckStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Duration;
import java.time.Instant;

/**
 * A store in the intake queue.
 *
 * @param waitingSince when its longest waiting upload came
 * @param lastUploadAt when its newest waiting upload came
 * @param readyBy      {@code waitingSince} and the hours of {@code jeparla.intake}
 * @param overdue      {@code readyBy} has passed
 * @param photos       original photos that wait (on products and single ones), AI images not counted
 * @param products     products that wait
 * @param singlePhotos photos without a product yet, part of {@code photos}
 */
@Schema(name = "AdminIntake", requiredProperties = {"storeId", "storeName", "storeStatus", "sellerStatus",
        "waitingSince", "lastUploadAt", "readyBy", "overdue", "photos", "products", "singlePhotos"})
public record AdminIntakeDto(long storeId, String storeName, StoreStatus storeStatus, CheckStatus sellerStatus,
        Instant waitingSince, Instant lastUploadAt, Instant readyBy, boolean overdue, long photos, long products,
        long singlePhotos) {

    public static AdminIntakeDto of(Waiting waiting, Instant now, Duration deadline) {
        Instant readyBy = waiting.since().plus(deadline);
        return new AdminIntakeDto(waiting.storeId(), waiting.storeName(), StoreStatus.valueOf(waiting.storeStatus()),
                CheckStatus.valueOf(waiting.sellerStatus()), waiting.since(), waiting.lastAt(), readyBy,
                now.isAfter(readyBy), waiting.photos(), waiting.products(), waiting.singlePhotos());
    }
}
