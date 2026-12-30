package az.jeparla.crm.dto;

import az.jeparla.crm.ExpenseKind;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

/**
 * One month of the store's books ({@code CrmMonth} in frontend/src/types/crm.ts). Amounts are decimal strings in AZN.
 * Open orders are in {@code sales} but in none of the sums.
 *
 * @param cost            the written costs of the goods sold
 * @param profit          revenue less {@code cost} and {@code expensesTotal}; too high while {@code withoutCost} > 0
 * @param withoutCost     sales whose cost is not written
 * @param belowCost       names of what was sold for less than it cost
 * @param goalLeft        what is still missing to the goal, "0.00" once reached; null without a goal
 * @param previousRevenue of the month before, or null when nothing was sold in it
 * @param change          revenue less {@code previousRevenue}; null with it
 * @param topExpense      the kind most was spent on, or null
 */
@Schema(name = "CrmMonth")
public record CrmMonthDto(String month, List<Sale> sales, List<Expense> expenses, String revenue, String cost,
        String expensesTotal, String profit, int openOrders, int withoutCost, List<String> belowCost,
        @Schema(nullable = true) String goal, @Schema(nullable = true) String goalLeft,
        @Schema(nullable = true) String previousRevenue, @Schema(nullable = true) String change,
        @Schema(nullable = true) TopExpense topExpense) {

    @Schema(name = "CrmSale")
    public record Sale(long id, LocalDate day, String title, String price, @Schema(nullable = true) String cost,
            boolean open) {
    }

    @Schema(name = "CrmExpense")
    public record Expense(long id, LocalDate day, ExpenseKind kind, @Schema(nullable = true) String note,
            String amount) {
    }

    @Schema(name = "CrmTopExpense")
    public record TopExpense(ExpenseKind kind, String amount) {
    }
}
