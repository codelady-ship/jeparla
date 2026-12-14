package az.jeparla.pricealert;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** Email choice of price and store notices (#359, #365) and the choice of store news (#365). */
public interface PriceAlertSettingsRepository extends Repository<PriceAlertSettings, Long> {

    Optional<PriceAlertSettings> findByUserId(Long userId);

    /** Users among {@code userIds} who turned price emails off. */
    @Query("select s.userId from PriceAlertSettings s where s.userId in :userIds and s.emailEnabled = false")
    List<Long> findEmailDisabled(@Param("userIds") Collection<Long> userIds);

    @Modifying
    @Query(value = """
            INSERT INTO price_alert_settings (user_id, email_enabled) VALUES (:userId, :emailEnabled)
            ON CONFLICT (user_id) DO UPDATE SET email_enabled = EXCLUDED.email_enabled, updated_at = now()
            """, nativeQuery = true)
    int upsert(@Param("userId") long userId, @Param("emailEnabled") boolean emailEnabled);

    @Modifying
    @Query(value = """
            INSERT INTO price_alert_settings (user_id, store_news_enabled) VALUES (:userId, :enabled)
            ON CONFLICT (user_id) DO UPDATE SET store_news_enabled = EXCLUDED.store_news_enabled, updated_at = now()
            """, nativeQuery = true)
    int upsertStoreNews(@Param("userId") long userId, @Param("enabled") boolean enabled);
}
