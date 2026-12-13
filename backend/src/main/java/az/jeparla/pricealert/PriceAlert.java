package az.jeparla.pricealert;

import az.jeparla.auth.User;
import az.jeparla.common.persistence.TimestampedEntity;
import az.jeparla.product.Product;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Currency;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * A buyer's price target on a product (#359, V73). Unique per user and product. {@code notifiedAt} is set once the
 * cheapest listed price reached the target, so it is notified once; setting the target again clears it. Written only
 * through {@link PriceAlertRepository#upsert}.
 */
@Entity
@Table(name = "price_alerts",
        uniqueConstraints = @UniqueConstraint(name = "price_alerts_user_product_key", columnNames = {"user_id",
                "product_id"}))
public class PriceAlert extends TimestampedEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id", nullable = false, updatable = false)
    private Product product;

    @Column(name = "target_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal targetAmount;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "target_currency", nullable = false, length = 3)
    private Currency targetCurrency;

    @Column(name = "notified_at")
    private Instant notifiedAt;

    protected PriceAlert() {
    }

    public User getUser() {
        return user;
    }

    public Product getProduct() {
        return product;
    }

    public BigDecimal getTargetAmount() {
        return targetAmount;
    }

    public Currency getTargetCurrency() {
        return targetCurrency;
    }

    /** When the target was reached and the buyer told, or null while it waits. */
    public Instant getNotifiedAt() {
        return notifiedAt;
    }
}
