package az.jeparla.plan.dto;

import az.jeparla.store.StorePlan;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * The plan an admin gives a store (#397); extending is the same plan with a later day.
 *
 * @param planEndsOn PREMIUM: today (Asia/Baku) or later. FREE: the join day or later, so a store can go back to its
 *                   original free month even when that is over. At most 5 years ahead.
 * @param note       optional, kept in the audit log; the seller does not see it
 */
public record StorePlanRequest(@NotNull StorePlan plan, @NotNull LocalDate planEndsOn,
        @Size(max = 500) String note) {
}
