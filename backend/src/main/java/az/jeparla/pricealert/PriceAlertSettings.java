package az.jeparla.pricealert;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * Whether a buyer's price notifications also go by email (#359, V73). No row means the default: email on. In-app
 * notifications are always on. Written only through {@link PriceAlertSettingsRepository#upsert}.
 */
@Entity
@Table(name = "price_alert_settings")
public class PriceAlertSettings {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "email_enabled", nullable = false)
    private boolean emailEnabled;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected PriceAlertSettings() {
    }

    public Long getUserId() {
        return userId;
    }

    public boolean isEmailEnabled() {
        return emailEnabled;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
