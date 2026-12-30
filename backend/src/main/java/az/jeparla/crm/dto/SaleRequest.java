package az.jeparla.crm.dto;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * A sale or an order. {@code cost}: what the goods cost the store, or null when it does not know; {@code open}: not
 * handed over yet, so not counted.
 */
public record SaleRequest(@NotNull LocalDate day, @NotBlank @Size(max = 120) String title,
        @NotNull @Positive @Digits(integer = 10, fraction = 2) BigDecimal price,
        @PositiveOrZero @Digits(integer = 10, fraction = 2) BigDecimal cost, boolean open) {

    public SaleRequest {
        title = title == null ? null : title.strip();
    }
}
