package az.jeparla.cart;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** Cart rows of signed-in buyers (#359). Always scoped to the user. */
public interface CartRepository extends Repository<CartItem, Long> {

    boolean existsByUserIdAndProductId(Long userId, Long productId);

    long countByUserId(Long userId);

    /** Every row of the user, newest first (the caller keeps only listed products). */
    @Query("select c from CartItem c where c.user.id = :userId order by c.createdAt desc, c.id desc")
    List<CartItem> findByUserIdNewestFirst(@Param("userId") Long userId);

    /**
     * Adds the product with its current price unless it is in the cart already (idempotent, also when two requests
     * race: the unique key decides). Returns 1 when a row was added, 0 when it existed.
     */
    @Modifying
    @Query(value = """
            INSERT INTO cart_items (user_id, product_id, saved_price, saved_currency)
            VALUES (:userId, :productId, :price, :currency)
            ON CONFLICT ON CONSTRAINT cart_items_user_product_key DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(@Param("userId") long userId, @Param("productId") long productId,
            @Param("price") BigDecimal price, @Param("currency") String currency);

    /** {@link #insertIfAbsent} with the price and time the guest added it in the browser. */
    @Modifying
    @Query(value = """
            INSERT INTO cart_items (user_id, product_id, saved_price, saved_currency, created_at)
            VALUES (:userId, :productId, :price, :currency, :savedAt)
            ON CONFLICT ON CONSTRAINT cart_items_user_product_key DO NOTHING
            """, nativeQuery = true)
    int insertSavedIfAbsent(@Param("userId") long userId, @Param("productId") long productId,
            @Param("price") BigDecimal price, @Param("currency") String currency, @Param("savedAt") Instant savedAt);

    /** Removes one product from the user's cart; returns the number of rows removed (0 or 1). */
    @Modifying
    @Query("delete from CartItem c where c.user.id = :userId and c.product.id = :productId")
    int deleteByUserIdAndProductId(@Param("userId") Long userId, @Param("productId") Long productId);
}
