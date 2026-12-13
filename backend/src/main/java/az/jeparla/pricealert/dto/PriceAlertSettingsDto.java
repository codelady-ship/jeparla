package az.jeparla.pricealert.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

/**
 * Whether price notifications (price drops, reached targets) also go by email (#359). In-app notifications are
 * always on. Default true.
 */
@Schema(name = "PriceAlertSettings", requiredProperties = {"emailEnabled"})
public record PriceAlertSettingsDto(@NotNull Boolean emailEnabled) {
}
