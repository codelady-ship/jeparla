package az.jeparla.crm.dto;

import az.jeparla.crm.ExpenseKind;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;

/** An expense; the note is optional. */
public record ExpenseRequest(@NotNull LocalDate day, @NotNull ExpenseKind kind, @Size(max = 120) String note,
        @NotNull @Positive @Digits(integer = 10, fraction = 2) BigDecimal amount) {

    public ExpenseRequest {
        note = note == null || note.isBlank() ? null : note.strip();
    }
}
