package az.jeparla.plan;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.plan.dto.StorePlanDto;
import az.jeparla.plan.dto.StorePlanRequest;
import az.jeparla.product.CatalogLocks;
import az.jeparla.store.Store;
import az.jeparla.store.StorePlan;
import az.jeparla.store.StorePlanPeriod;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * An admin changes the plan of a store (#397). Every change is audited with the old and the new period and closes
 * the seller's open request; saving the same period only closes the request. An admin never decides about a store they
 * own.
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminStorePlanService {

    /** Guards against a mistyped year. */
    static final int MAX_YEARS_AHEAD = 5;

    private final EntityManager entityManager;
    private final CatalogLocks locks;
    private final StorePlanNotices notices;
    private final AuditService audit;
    private final Clock clock;

    public AdminStorePlanService(EntityManager entityManager, CatalogLocks locks, StorePlanNotices notices,
            AuditService audit, Clock clock) {
        this.entityManager = entityManager;
        this.locks = locks;
        this.notices = notices;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional
    public StorePlanDto change(long storeId, StorePlanRequest request) {
        Store store = entityManager.find(Store.class, storeId);
        if (store == null) {
            throw ApiException.notFound();
        }
        if (store.isOwnedBy(CurrentUser.id())) {
            throw new AccessDeniedException("An admin does not decide the plan of their own store");
        }
        // The audit entry of a second change at the same time starts from the first one's result.
        locks.lock(store);
        StorePlan plan = request.plan();
        LocalDate endsOn = request.planEndsOn();
        StorePlanPeriod from = store.getPlanPeriod();
        boolean same = plan == from.getPlan() && endsOn.equals(from.getEndsOn());
        if (same && from.getRequestedAt() == null) {
            return StorePlanDto.of(store);
        }
        LocalDate today = LocalDate.ofInstant(clock.instant(), StorePlanPeriod.ZONE);
        LocalDate earliest = plan == StorePlan.PREMIUM ? today
                : LocalDate.ofInstant(store.getCreatedAt(), StorePlanPeriod.ZONE);
        if (!same && (endsOn.isBefore(earliest) || endsOn.isAfter(today.plusYears(MAX_YEARS_AHEAD)))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.plan_end_invalid", "planEndsOn");
        }
        store.setPlanPeriod(new StorePlanPeriod(plan, endsOn));
        entityManager.flush();
        notices.planChanged(storeId, today);
        String note = request.note() == null || request.note().isBlank() ? null : request.note().strip();
        String action = same ? "STORE_PLAN_REQUEST_CLOSED"
                : plan == from.getPlan() ? "STORE_PLAN_DATE_CHANGED" : "STORE_PLAN_" + plan;
        audit.record(action, AuditTargetType.STORE, store.getId(), store.getName(), note,
                "{\"from\":\"" + from.getPlan() + "\",\"fromEndsOn\":\"" + from.getEndsOn() + "\",\"to\":\"" + plan
                        + "\",\"toEndsOn\":\"" + endsOn + "\"}");
        return StorePlanDto.of(store);
    }
}
