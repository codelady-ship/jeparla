package az.jeparla.campaign;

import az.jeparla.common.persistence.NoDeleteRepository;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Campaigns (#360). Never deleted: the price history names them. */
public interface CampaignRepository extends NoDeleteRepository<Campaign, Long> {

    /** The store's campaigns: those that change prices now or later first, then the newest. */
    @Query("""
            select c from Campaign c where c.store.id = :storeId
            order by case when c.endsOn >= :day and c.pausedAt is null then 0 else 1 end, c.id desc
            """)
    List<Campaign> findForList(@Param("storeId") Long storeId, @Param("day") LocalDate day, Limit limit);

    /** Campaigns of the store that are neither over nor stopped. */
    long countByStoreIdAndPausedAtIsNullAndEndsOnGreaterThanEqual(Long storeId, LocalDate day);

    /**
     * Rows of a product id and the campaign that applies to it on {@code day} (at most one each, the service refuses
     * overlaps).
     */
    @Query("""
            select p, c from Campaign c join c.productIds p
            where p in :productIds and c.pausedAt is null
              and c.startsOn <= :day and c.endsOn >= :day
            order by c.id
            """)
    List<Object[]> findRunning(@Param("productIds") Collection<Long> productIds, @Param("day") LocalDate day);

    /** Products of the list that another campaign, not paused, already has on some of these days. */
    @Query("""
            select distinct p from Campaign c join c.productIds p
            where p in :productIds and c.pausedAt is null and c.id <> :exceptId
              and c.startsOn <= :endsOn and c.endsOn >= :startsOn
            """)
    List<Long> findTakenProducts(@Param("productIds") Collection<Long> productIds, @Param("exceptId") long exceptId,
            @Param("startsOn") LocalDate startsOn, @Param("endsOn") LocalDate endsOn);

    /** Live variants a campaign applies to on {@code day}, and those that still carry the price of one. */
    @Query("""
            select v.id from ProductVariant v
            where v.deletedAt is null and (v.campaign is not null or exists (
                select 1 from Campaign c join c.productIds p
                where p = v.product.id and c.pausedAt is null and c.startsOn <= :day and c.endsOn >= :day))
            order by v.id
            """)
    List<Long> findVariantIdsToRefresh(@Param("day") LocalDate day);
}
