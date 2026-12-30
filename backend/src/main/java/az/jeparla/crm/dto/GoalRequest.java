package az.jeparla.crm.dto;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.time.YearMonth;

/** How much the store wants to sell in the month; null takes the goal away. */
public record GoalRequest(@NotNull YearMonth month,
        @Positive @Digits(integer = 10, fraction = 2) BigDecimal amount) {
}
