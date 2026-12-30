package az.jeparla.intake;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * {@code jeparla.intake}: within how many hours a store's uploads are prepared (#646). The one place of the number in
 * the API; the frontend is built with the same value ({@code NEXT_PUBLIC_INTAKE_HOURS}, both from
 * {@code JEPARLA_INTAKE_HOURS}).
 */
@Validated
@ConfigurationProperties("jeparla.intake")
public record IntakeProperties(@DefaultValue("24") @Min(1) @Max(168) int hours) {

    public Duration deadline() {
        return Duration.ofHours(hours);
    }
}
