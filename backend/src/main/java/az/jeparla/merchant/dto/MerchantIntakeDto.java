package az.jeparla.merchant.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * What of the seller's uploads waits for the Jeparla team.
 *
 * @param photoCount    original photos of the store, AI images not counted
 * @param photos        original photos that wait now
 * @param products      products that wait now
 * @param waitingSince  when the longest waiting upload came, or null when nothing waits
 * @param readyBy       24 hours after {@code waitingSince}, or null
 * @param overdue       {@code readyBy} has passed
 * @param speedUp       how to ask for a faster catalog: after the 30 photo notice, while something waits and a
 *                      support phone is configured; otherwise null
 */
@Schema(name = "MerchantIntake", requiredProperties = {"photoCount", "photos", "products", "overdue"})
public record MerchantIntakeDto(long photoCount, long photos, long products,
        @Schema(nullable = true) Instant waitingSince, @Schema(nullable = true) Instant readyBy, boolean overdue,
        @Schema(nullable = true) SpeedUpDto speedUp) {

    /**
     * @param phone   support number, E.164
     * @param display the number as people read it
     * @param text    what to write, the same words in every language
     */
    @Schema(name = "MerchantIntakeSpeedUp", requiredProperties = {"phone", "display", "text"})
    public record SpeedUpDto(@Schema(example = "+994501234567") String phone,
            @Schema(example = "+994 50 123 45 67") String display, String text) {
    }
}
