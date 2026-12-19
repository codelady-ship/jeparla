package az.jeparla.plan;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.plan.dto.StorePlanDto;
import az.jeparla.product.CatalogLocks;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.time.Clock;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A seller asks for PREMIUM (#397), at any time and on either plan (also to continue it). The request is only a message
 * to the team: the plan stays as it is until an admin changes it.
 */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantStorePlanService {

    private final StoreRepository stores;
    private final CatalogLocks locks;
    private final StorePlanNotices notices;
    private final AuditService audit;
    private final Clock clock;

    public MerchantStorePlanService(StoreRepository stores, CatalogLocks locks, StorePlanNotices notices,
            AuditService audit, Clock clock) {
        this.stores = stores;
        this.locks = locks;
        this.notices = notices;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional
    public StorePlanDto request() {
        Store store = stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
        // Locked and read again: a double click makes one request, and an admin's change meanwhile is not undone.
        locks.lock(store);
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
        if (store.getPlanPeriod().getRequestedAt() != null) {
            return StorePlanDto.of(store);
        }
        store.setPlanPeriod(store.getPlanPeriod().requested(clock.instant()));
        audit.record("STORE_PLAN_REQUESTED", AuditTargetType.STORE, store.getId(), store.getName(), null, null);
        notices.requested(store);
        return StorePlanDto.of(store);
    }
}
