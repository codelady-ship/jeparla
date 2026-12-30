package az.jeparla.admin;

import az.jeparla.admin.dto.AdminIntakeDetailDto;
import az.jeparla.admin.dto.AdminIntakeDto;
import az.jeparla.auth.CurrentUser;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.intake.IntakeProperties;
import az.jeparla.intake.IntakeStore;
import az.jeparla.merchant.StoreUploads;
import az.jeparla.product.CatalogLocks;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import java.time.Clock;
import java.time.Instant;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The intake queue of the admin panel. It only shows what waits; publishing stays with the store, seller and product
 * decisions of {@link AdminModerationService}.
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminIntakeService {

    private static final int MAX_PRODUCTS = 200;

    private final IntakeStore intake;
    private final StoreUploads uploads;
    private final StoreRepository stores;
    private final AuditService audit;
    private final CatalogLocks locks;
    private final Clock clock;
    private final IntakeProperties properties;

    public AdminIntakeService(IntakeStore intake, StoreUploads uploads, StoreRepository stores, AuditService audit,
            CatalogLocks locks, Clock clock, IntakeProperties properties) {
        this.properties = properties;
        this.intake = intake;
        this.uploads = uploads;
        this.stores = stores;
        this.audit = audit;
        this.locks = locks;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PageDto<AdminIntakeDto> queue(int page, int size) {
        PageRequest request = AdminPages.of(page, size, Sort.unsorted());
        Instant now = clock.instant();
        return PageDto.of(new PageImpl<>(intake.queue(size, request.getOffset()), request, intake.countQueue()),
                waiting -> AdminIntakeDto.of(waiting, now, properties.deadline()));
    }

    @Transactional(readOnly = true)
    public AdminIntakeDetailDto store(long storeId) {
        return detail(stores.findById(storeId).orElseThrow(ApiException::notFound));
    }

    @Transactional
    public AdminIntakeDetailDto photosDone(long storeId, Instant until) {
        Store store = stores.findById(storeId).orElseThrow(ApiException::notFound);
        if (store.isOwnedBy(CurrentUser.id())) {
            throw new AccessDeniedException("An admin does not prepare their own store");
        }
        // Like an upload: a photo that comes at the same time sees this decision and starts a new batch (#551).
        locks.lock(store);
        Instant now = clock.instant();
        intake.photosDone(storeId, CurrentUser.id(), until.isAfter(now) ? now : until);
        audit.record("INTAKE_PHOTOS_DONE", AuditTargetType.STORE, storeId, store.getName(), null, null);
        return detail(store);
    }

    private AdminIntakeDetailDto detail(Store store) {
        Instant now = clock.instant();
        return new AdminIntakeDetailDto(store.getId(), store.getName(), store.getStatus(), store.getSellerStatus(),
                intake.waiting(store.getId()).map(waiting -> AdminIntakeDto.of(waiting, now, properties.deadline())).orElse(null),
                uploads.products(intake.waitingProducts(store.getId(), MAX_PRODUCTS)),
                uploads.photos(store.getId(), intake.photosDoneAt(store.getId()).orElse(null)),
                store.getVideoSharing());
    }
}
