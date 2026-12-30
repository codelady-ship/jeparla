package az.jeparla.crm;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.crm.dto.CrmMonthDto;
import az.jeparla.crm.dto.ExpenseRequest;
import az.jeparla.crm.dto.GoalRequest;
import az.jeparla.crm.dto.SaleRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.YearMonth;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The seller's own books (#362). The store is always the signed-in seller's; nobody else reads them here. */
@RestController
@RequestMapping("/api/v1/merchant/crm")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: books", description = "Sales, expenses, profit and goal of the own store (MERCHANT)")
public class CrmController {

    private final CrmService crm;
    private final RateLimitService rateLimits;

    public CrmController(CrmService crm, RateLimitService rateLimits) {
        this.crm = crm;
        this.rateLimits = rateLimits;
    }

    @GetMapping
    @Operation(summary = "One month: sales, expenses and what they add up to", description = "month as 2026-12.")
    public CrmMonthDto month(@RequestParam YearMonth month) {
        return crm.month(month);
    }

    @PostMapping("/sales")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Write down a sale or an order")
    public void addSale(@Valid @RequestBody SaleRequest request) {
        limit();
        crm.addSale(request);
    }

    @PutMapping("/sales/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Change a sale or an order", description = "404 crm.not_found, also for another store's.")
    public void changeSale(@PathVariable long id, @Valid @RequestBody SaleRequest request) {
        limit();
        crm.changeSale(id, request);
    }

    @DeleteMapping("/sales/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete a sale or an order")
    public void deleteSale(@PathVariable long id) {
        limit();
        crm.deleteSale(id);
    }

    @PostMapping("/expenses")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Write down an expense")
    public void addExpense(@Valid @RequestBody ExpenseRequest request) {
        limit();
        crm.addExpense(request);
    }

    @PutMapping("/expenses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Change an expense", description = "404 crm.not_found, also for another store's.")
    public void changeExpense(@PathVariable long id, @Valid @RequestBody ExpenseRequest request) {
        limit();
        crm.changeExpense(id, request);
    }

    @DeleteMapping("/expenses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Delete an expense")
    public void deleteExpense(@PathVariable long id) {
        limit();
        crm.deleteExpense(id);
    }

    @PutMapping("/goal")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Set the sales goal of a month; a null amount takes it away")
    public void setGoal(@Valid @RequestBody GoalRequest request) {
        limit();
        crm.setGoal(request);
    }

    private void limit() {
        rateLimits.check(RateLimitPolicy.CRM_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
    }
}
