package az.jeparla.plan.dto;

import az.jeparla.store.Store;
import az.jeparla.store.StorePlan;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;

/**
 * The plan of a store and the day its period ends (#397).
 *
 * @param planRequestedAt when the seller asked for PREMIUM, while the request is open, or null
 */
@Schema(name = "StorePlan", requiredProperties = {"storeId", "plan", "planEndsOn"})
public record StorePlanDto(long storeId, StorePlan plan, LocalDate planEndsOn,
        @Schema(nullable = true) Instant planRequestedAt) {

    public static StorePlanDto of(Store store) {
        return new StorePlanDto(store.getId(), store.getPlanPeriod().getPlan(), store.getPlanPeriod().getEndsOn(),
                store.getPlanPeriod().getRequestedAt());
    }
}
