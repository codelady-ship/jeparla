package az.jeparla.pricealert;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * Whether a buyer's price and store notices also go by email (#359, V73), and whether the buyer wants news of the
 * stores they like at all (#365, V74). No row means the defaults: both on. In-app price notifications are always
 * on. Written only through the upserts of {@link PriceAlertSettingsRepository}.
 */
@Entity
@Table(name = "price_alert_settings")
public class PriceAlertSettings {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "email_enabled", nullable = false)
    private boolean emailEnabled;

    @Column(name = "store_news_enabled", nullable = false)
    private boolean storeNewsEnabled;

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

    public boolean isStoreNewsEnabled() {
        return storeNewsEnabled;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
