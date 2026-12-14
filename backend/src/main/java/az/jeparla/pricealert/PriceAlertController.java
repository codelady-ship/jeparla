package az.jeparla.pricealert;

import az.jeparla.pricealert.dto.PriceAlertDto;
import az.jeparla.pricealert.dto.PriceAlertRequest;
import az.jeparla.pricealert.dto.PriceAlertSettingsDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Price targets of the signed-in buyer and the email choice of price notifications (#359). Always the token's own;
 * never cached ({@code Cache-Control: no-store}).
 */
@RestController
@RequestMapping("/api/v1/price-alerts")
@PreAuthorize("hasRole('USER')")
@Tag(name = "Price alerts", description = "Price targets and price notification settings of the signed-in user")
public class PriceAlertController {

    private final PriceAlertService alerts;

    public PriceAlertController(PriceAlertService alerts) {
        this.alerts = alerts;
    }

    @GetMapping
    @Operation(summary = "My price targets, newest first, with today's price",
            description = "Products no longer listed are left out.")
    public List<PriceAlertDto> list() {
        return alerts.list();
    }

    @PutMapping("/{productId}")
    @Operation(summary = "Set or replace the price target of a product",
            description = "Notified once, in-app and by email unless turned off, when the cheapest listed price is at "
                    + "or below the target. Setting it again replaces the target and notifies again.")
    @ApiResponse(responseCode = "204", description = "Set")
    @ApiResponse(responseCode = "400", description = "priceAlerts.amount (zero), or not a decimal amount in AZN")
    @ApiResponse(responseCode = "404", description = "Unknown or not listed product")
    @ApiResponse(responseCode = "409", description = "priceAlerts.limit (" + PriceAlertService.MAX_ALERTS
            + " products)")
    public ResponseEntity<Void> set(@PathVariable long productId, @Valid @RequestBody PriceAlertRequest request) {
        alerts.set(productId, request);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{productId}")
    @Operation(summary = "Remove the price target of a product (idempotent)")
    @ApiResponse(responseCode = "204", description = "Removed, or there was none")
    public ResponseEntity<Void> remove(@PathVariable long productId) {
        alerts.remove(productId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/settings")
    @Operation(summary = "Whether price and store notices also go by email, and whether store news is on "
            + "(both default true; in-app price notifications always on)")
    public PriceAlertSettingsDto settings() {
        return alerts.settings();
    }

    @PutMapping("/settings")
    @Operation(summary = "Turn price and store emails on or off, and store news (optional, null keeps it)")
    @ApiResponse(responseCode = "204", description = "Saved")
    public ResponseEntity<Void> updateSettings(@Valid @RequestBody PriceAlertSettingsDto request) {
        alerts.updateSettings(request);
        return ResponseEntity.noContent().build();
    }
}
