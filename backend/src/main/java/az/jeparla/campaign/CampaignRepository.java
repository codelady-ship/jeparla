package az.jeparla.campaign;

import az.jeparla.common.persistence.NoDeleteRepository;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Campaigns (#360). Never deleted: the price history names them. */
public interface CampaignRepository extends NoDeleteRepository<Campaign, Long> {

    List<Campaign> findTop200ByStoreIdOrderByIdDesc(Long storeId);

    /** Campaigns of the store that are not over yet. */
    long countByStoreIdAndEndsOnGreaterThanEqual(Long storeId, LocalDate day);

    /** The campaign that applies to the product on {@code day} (at most one, the service refuses overlaps). */
    @Query("""
            select c from Campaign c
            where :productId member of c.productIds and c.pausedAt is null
              and c.startsOn <= :day and c.endsOn >= :day
            order by c.id
            """)
    List<Campaign> findRunning(@Param("productId") Long productId, @Param("day") LocalDate day);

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
