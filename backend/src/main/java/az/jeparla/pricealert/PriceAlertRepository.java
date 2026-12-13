package az.jeparla.pricealert;

import java.math.BigDecimal;
import java.util.List;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** Price targets of signed-in buyers (#359). Always scoped to the user. */
public interface PriceAlertRepository extends Repository<PriceAlert, Long> {

    boolean existsByUserIdAndProductId(Long userId, Long productId);

    long countByUserId(Long userId);

    /** Every alert of the user, newest first (the caller keeps only listed products). */
    @Query("select a from PriceAlert a where a.user.id = :userId order by a.createdAt desc, a.id desc")
    List<PriceAlert> findByUserIdNewestFirst(@Param("userId") Long userId);

    /**
     * Sets the target of the user on the product: a new row, or the existing one gets the new target and waits
     * again ({@code notified_at} cleared). One statement, so two requests that race leave one row.
     */
    @Modifying
    @Query(value = """
            INSERT INTO price_alerts (user_id, product_id, target_amount, target_currency)
            VALUES (:userId, :productId, :amount, :currency)
            ON CONFLICT ON CONSTRAINT price_alerts_user_product_key DO UPDATE
                SET target_amount = EXCLUDED.target_amount, target_currency = EXCLUDED.target_currency,
                    notified_at = NULL, updated_at = now()
            """, nativeQuery = true)
    int upsert(@Param("userId") long userId, @Param("productId") long productId, @Param("amount") BigDecimal amount,
            @Param("currency") String currency);

    /** Removes the user's alert on the product; returns the number of rows removed (0 or 1). */
    @Modifying
    @Query("delete from PriceAlert a where a.user.id = :userId and a.product.id = :productId")
    int deleteByUserIdAndProductId(@Param("userId") Long userId, @Param("productId") Long productId);
}
