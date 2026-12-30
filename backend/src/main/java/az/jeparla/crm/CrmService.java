package az.jeparla.crm;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.dto.Decimal;
import az.jeparla.common.error.ApiException;
import az.jeparla.crm.CrmStore.ExpenseRow;
import az.jeparla.crm.CrmStore.SaleRow;
import az.jeparla.crm.dto.CrmMonthDto;
import az.jeparla.crm.dto.ExpenseRequest;
import az.jeparla.crm.dto.GoalRequest;
import az.jeparla.crm.dto.SaleRequest;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The signed-in seller's own books (#362). The sums are plain rules, so the page can say them in plain words. */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class CrmService {

    /** Rows of one kind a store may have in a month: far more than a shop writes by hand. */
    static final int MAX_ROWS = 1000;
    private static final int FIRST_YEAR = 2000;
    private static final int LAST_YEAR = 2100;
    private static final BigDecimal ZERO = new BigDecimal("0.00");

    private final CrmStore crm;
    private final StoreRepository stores;

    public CrmService(CrmStore crm, StoreRepository stores) {
        this.crm = crm;
        this.stores = stores;
    }

    @Transactional(readOnly = true)
    public CrmMonthDto month(YearMonth month) {
        checkYear(month.getYear());
        long storeId = own().getId();
        List<SaleRow> all = crm.sales(storeId, month);
        List<ExpenseRow> expenses = crm.expenses(storeId, month);
        List<SaleRow> sold = all.stream().filter(s -> !s.open()).toList();

        BigDecimal revenue = sold.stream().map(SaleRow::price).reduce(ZERO, BigDecimal::add);
        BigDecimal cost = sold.stream().map(SaleRow::cost).filter(c -> c != null).reduce(ZERO, BigDecimal::add);
        Map<ExpenseKind, BigDecimal> byKind = new EnumMap<>(ExpenseKind.class);
        expenses.forEach(e -> byKind.merge(e.kind(), e.amount(), BigDecimal::add));
        BigDecimal spent = byKind.values().stream().reduce(ZERO, BigDecimal::add);
        Optional<BigDecimal> goal = crm.goal(storeId, month);
        Optional<BigDecimal> before = crm.revenue(storeId, month.minusMonths(1));

        return new CrmMonthDto(month.toString(),
                all.stream().map(s -> new CrmMonthDto.Sale(s.id(), s.day(), s.title(), Decimal.of(s.price()),
                        Decimal.of(s.cost()), s.open())).toList(),
                expenses.stream().map(e -> new CrmMonthDto.Expense(e.id(), e.day(), e.kind(), e.note(),
                        Decimal.of(e.amount()))).toList(),
                Decimal.of(revenue), Decimal.of(cost), Decimal.of(spent),
                Decimal.of(revenue.subtract(cost).subtract(spent)), all.size() - sold.size(),
                (int) sold.stream().filter(s -> s.cost() == null).count(),
                sold.stream().filter(s -> s.cost() != null && s.cost().compareTo(s.price()) > 0).map(SaleRow::title)
                        .toList(),
                Decimal.of(goal.orElse(null)),
                goal.map(g -> Decimal.of(g.subtract(revenue).max(ZERO))).orElse(null),
                Decimal.of(before.orElse(null)), before.map(b -> Decimal.of(revenue.subtract(b))).orElse(null),
                byKind.entrySet().stream().max(Comparator.comparing(Map.Entry::getValue))
                        .map(e -> new CrmMonthDto.TopExpense(e.getKey(), Decimal.of(e.getValue()))).orElse(null));
    }

    @Transactional
    public void addSale(SaleRequest request) {
        long storeId = writable(request.day());
        checkRoom(crm.sales(storeId, YearMonth.from(request.day())).size());
        crm.addSale(storeId, request);
    }

    @Transactional
    public void changeSale(long id, SaleRequest request) {
        found(crm.changeSale(writable(request.day()), id, request));
    }

    @Transactional
    public void deleteSale(long id) {
        found(crm.deleteSale(writable(), id));
    }

    @Transactional
    public void addExpense(ExpenseRequest request) {
        long storeId = writable(request.day());
        checkRoom(crm.expenses(storeId, YearMonth.from(request.day())).size());
        crm.addExpense(storeId, request);
    }

    @Transactional
    public void changeExpense(long id, ExpenseRequest request) {
        found(crm.changeExpense(writable(request.day()), id, request));
    }

    @Transactional
    public void deleteExpense(long id) {
        found(crm.deleteExpense(writable(), id));
    }

    @Transactional
    public void setGoal(GoalRequest request) {
        checkYear(request.month().getYear());
        crm.setGoal(writable(), request.month(), request.amount());
    }

    private static void found(boolean changed) {
        if (!changed) {
            throw new ApiException(HttpStatus.NOT_FOUND, "crm.not_found");
        }
    }

    private static void checkRoom(int rows) {
        if (rows >= MAX_ROWS) {
            throw new ApiException(HttpStatus.CONFLICT, "crm.full");
        }
    }

    private static void checkYear(int year) {
        if (year < FIRST_YEAR || year > LAST_YEAR) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "crm.date");
        }
    }

    private long writable(LocalDate day) {
        checkYear(day.getYear());
        return writable();
    }

    private long writable() {
        Store store = own();
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
        return store.getId();
    }

    private Store own() {
        return stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
    }
}
