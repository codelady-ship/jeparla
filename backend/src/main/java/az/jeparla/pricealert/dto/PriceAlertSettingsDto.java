package az.jeparla.pricealert.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/**
 * The buyer's notice settings (#359, #365). In-app price notifications are always on.
 *
 * @param emailEnabled     price and store notices also go by email (default true)
 * @param storeNewsEnabled the buyer hears when a store they like lists a new product (default true); optional in a
 *                         request, where null keeps the current value
 */
@Schema(name = "PriceAlertSettings", requiredProperties = {"emailEnabled"})
public record PriceAlertSettingsDto(@NotNull Boolean emailEnabled, Boolean storeNewsEnabled) {
}
