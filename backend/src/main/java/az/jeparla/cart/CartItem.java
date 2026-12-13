package az.jeparla.cart;

import az.jeparla.auth.User;
import az.jeparla.common.persistence.CreatedEntity;
import az.jeparla.product.Product;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.math.BigDecimal;
import java.util.Currency;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * A product in the signed-in buyer's cart (#359, V73). Unique per user and product. Keeps the price of the cheapest
 * live variant when it was added, so the page shows the change and the price-drop job knows what the buyer saw.
 * Rows are written only through {@link CartRepository#insertIfAbsent} (idempotent under races).
 */
@Entity
@Table(name = "cart_items",
        uniqueConstraints = @UniqueConstraint(name = "cart_items_user_product_key", columnNames = {"user_id",
                "product_id"}))
public class CartItem extends CreatedEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id", nullable = false, updatable = false)
    private Product product;

    @Column(name = "saved_price", precision = 12, scale = 2, updatable = false)
    private BigDecimal savedPrice;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "saved_currency", length = 3, updatable = false)
    private Currency savedCurrency;

    protected CartItem() {
    }

    public User getUser() {
        return user;
    }

    public Product getProduct() {
        return product;
    }

    /** Price when added, or null when it was not known. */
    public BigDecimal getSavedPrice() {
        return savedPrice;
    }

    public Currency getSavedCurrency() {
        return savedCurrency;
    }
}
