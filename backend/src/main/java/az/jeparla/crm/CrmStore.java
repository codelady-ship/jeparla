package az.jeparla.crm;

import az.jeparla.crm.dto.ExpenseRequest;
import az.jeparla.crm.dto.SaleRequest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** The SQL of the store's books. Every statement names the store: a row of another one is never found. */
@Component
class CrmStore {

    record SaleRow(long id, LocalDate day, String title, BigDecimal price, BigDecimal cost, boolean open) {
    }

    record ExpenseRow(long id, LocalDate day, ExpenseKind kind, String note, BigDecimal amount) {
    }

    private final JdbcTemplate jdbc;

    CrmStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    List<SaleRow> sales(long storeId, YearMonth month) {
        return jdbc.query("""
                SELECT id, day, title, price, cost, open FROM crm_sales
                WHERE store_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC, id DESC
                """, (rs, i) -> new SaleRow(rs.getLong("id"), rs.getObject("day", LocalDate.class),
                        rs.getString("title"), rs.getBigDecimal("price"), rs.getBigDecimal("cost"),
                        rs.getBoolean("open")),
                storeId, month.atDay(1), month.atEndOfMonth());
    }

    List<ExpenseRow> expenses(long storeId, YearMonth month) {
        return jdbc.query("""
                SELECT id, day, kind, note, amount FROM crm_expenses
                WHERE store_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC, id DESC
                """, (rs, i) -> new ExpenseRow(rs.getLong("id"), rs.getObject("day", LocalDate.class),
                        ExpenseKind.valueOf(rs.getString("kind")), rs.getString("note"), rs.getBigDecimal("amount")),
                storeId, month.atDay(1), month.atEndOfMonth());
    }

    /** What was sold and handed over in the month; empty when nothing was. */
    Optional<BigDecimal> revenue(long storeId, YearMonth month) {
        return Optional.ofNullable(jdbc.queryForObject("""
                SELECT sum(price) FROM crm_sales WHERE store_id = ? AND day BETWEEN ? AND ? AND NOT open
                """, BigDecimal.class, storeId, month.atDay(1), month.atEndOfMonth()));
    }

    Optional<BigDecimal> goal(long storeId, YearMonth month) {
        return jdbc.queryForList("SELECT amount FROM crm_goals WHERE store_id = ? AND month = ?", BigDecimal.class,
                storeId, month.atDay(1)).stream().findFirst();
    }

    void addSale(long storeId, SaleRequest r) {
        jdbc.update("INSERT INTO crm_sales (store_id, day, title, price, cost, open) VALUES (?, ?, ?, ?, ?, ?)",
                storeId, r.day(), r.title(), r.price(), r.cost(), r.open());
    }

    boolean changeSale(long storeId, long id, SaleRequest r) {
        return jdbc.update("""
                UPDATE crm_sales SET day = ?, title = ?, price = ?, cost = ?, open = ? WHERE id = ? AND store_id = ?
                """, r.day(), r.title(), r.price(), r.cost(), r.open(), id, storeId) == 1;
    }

    boolean deleteSale(long storeId, long id) {
        return jdbc.update("DELETE FROM crm_sales WHERE id = ? AND store_id = ?", id, storeId) == 1;
    }

    void addExpense(long storeId, ExpenseRequest r) {
        jdbc.update("INSERT INTO crm_expenses (store_id, day, kind, note, amount) VALUES (?, ?, ?, ?, ?)", storeId,
                r.day(), r.kind().name(), r.note(), r.amount());
    }

    boolean changeExpense(long storeId, long id, ExpenseRequest r) {
        return jdbc.update("""
                UPDATE crm_expenses SET day = ?, kind = ?, note = ?, amount = ? WHERE id = ? AND store_id = ?
                """, r.day(), r.kind().name(), r.note(), r.amount(), id, storeId) == 1;
    }

    boolean deleteExpense(long storeId, long id) {
        return jdbc.update("DELETE FROM crm_expenses WHERE id = ? AND store_id = ?", id, storeId) == 1;
    }

    void setGoal(long storeId, YearMonth month, BigDecimal amount) {
        if (amount == null) {
            jdbc.update("DELETE FROM crm_goals WHERE store_id = ? AND month = ?", storeId, month.atDay(1));
            return;
        }
        jdbc.update("""
                INSERT INTO crm_goals (store_id, month, amount) VALUES (?, ?, ?)
                ON CONFLICT (store_id, month) DO UPDATE SET amount = excluded.amount
                """, storeId, month.atDay(1), amount);
    }
}
