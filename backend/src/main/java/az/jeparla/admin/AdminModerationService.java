package az.jeparla.admin;

import az.jeparla.admin.dto.AdminProductDto;
import az.jeparla.admin.dto.AdminStoreDto;
import az.jeparla.admin.dto.AuditLogDto;
import az.jeparla.admin.dto.ProductDecisionRequest;
import az.jeparla.admin.dto.SellerCheckRequest;
import az.jeparla.admin.dto.StoreStatusRequest;
import az.jeparla.admin.dto.TaxIdCheckRequest;
import az.jeparla.auth.CurrentUser;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.i18n.Language;
import az.jeparla.common.i18n.SearchText;
import az.jeparla.common.storage.ImageUrls;
import az.jeparla.merchant.ReviewRequests;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.product.CatalogLocks;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.Product;
import az.jeparla.product.ProductFirstPublished;
import az.jeparla.product.ProductRepository;
import az.jeparla.product.ProductSpecifications;
import az.jeparla.product.ProductStatus;
import az.jeparla.sample.SampleStores;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import az.jeparla.verification.CheckStatus;
import az.jeparla.verification.SellerDeclarationRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Moderation by the Jeparla team (#40): store status, the seller check, product review and the audit log.
 * Every decision is audited with its reason, and the seller is notified in their language (#138). An admin
 * never decides about a store they own.
 *
 * <p>Honesty (CLAUDE.md): the seller check is the admin's confirmation of the seller (VÖEN in the state
 * register, contact); the documents and expertise checks become VERIFIED only through approved documents
 * ({@code AdminDocumentService}), never here. A PRECIOUS product is published only when its seller has
 * confirmed the declaration (#138).
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminModerationService {

    private static final int MAX_PAGE_SIZE = 100;
    private static final int MIN_REASON = 10;
    private static final int MAX_WORDS = 8;
    private static final String STORE_LINK = "/merchant/profile";
    private static final String PRODUCTS_LINK = "/merchant/products";

    private final StoreRepository stores;
    private final ProductRepository products;
    private final SellerDeclarationRepository declarations;
    private final AuditLogRepository auditLogs;
    private final AuditService audit;
    private final NotificationService notifications;
    private final ImageUrls imageUrls;
    private final Clock clock;
    private final ApplicationEventPublisher events;
    private final ReviewRequests reviewRequests;
    private final CatalogLocks locks;
    private final SampleStores samples;

    public AdminModerationService(StoreRepository stores, ProductRepository products,
            SellerDeclarationRepository declarations, AuditLogRepository auditLogs, AuditService audit,
            NotificationService notifications, ImageUrls imageUrls, Clock clock, ApplicationEventPublisher events,
            ReviewRequests reviewRequests, CatalogLocks locks, SampleStores samples) {
        this.reviewRequests = reviewRequests;
        this.stores = stores;
        this.products = products;
        this.declarations = declarations;
        this.auditLogs = auditLogs;
        this.audit = audit;
        this.notifications = notifications;
        this.imageUrls = imageUrls;
        this.clock = clock;
        this.events = events;
        this.locks = locks;
        this.samples = samples;
    }

    // ------------------------------------------------------------------ stores

    /**
     * Stores, oldest first. Without filters the store applications ({@code PENDING}); with {@code sellerStatus}
     * alone the seller identity-check queue of every marketplace status (e.g. {@code sellerStatus=PENDING} or
     * {@code NONE}); with both, both apply.
     */
    @Transactional(readOnly = true)
    public PageDto<AdminStoreDto> stores(StoreStatus status, CheckStatus sellerStatus, int page, int size) {
        PageRequest request = pageRequest(page, size, Sort.by("createdAt", "id"));
        Page<Store> found;
        if (sellerStatus == null) {
            found = stores.findByStatus(status == null ? StoreStatus.PENDING : status, request);
        } else if (status == null) {
            found = stores.findBySellerStatus(sellerStatus, request);
        } else {
            found = stores.findByStatusAndSellerStatus(status, sellerStatus, request);
        }
        Map<Long, Long> counts = productCounts(found.map(Store::getId).toList());
        return PageDto.of(found, store -> AdminStoreDto.of(store, counts.getOrDefault(store.getId(), 0L)));
    }

    @Transactional(readOnly = true)
    public AdminStoreDto store(long id) {
        return storeDto(stores.findById(id).orElseThrow(ApiException::notFound));
    }

    /**
     * APPROVED, REJECTED (reason) or BLOCKED (reason); the same status again is a no-op. 409 {@code conflict} when
     * another admin changed the status while this request waited (#392): the decision was about the old one.
     */
    @Transactional
    public AdminStoreDto changeStoreStatus(long id, StoreStatusRequest request) {
        Store store = stores.findById(id).orElseThrow(ApiException::notFound);
        requireNotOwn(store);
        StoreStatus from = store.getStatus();
        locks.lock(store);
        StoreStatus to = request.status();
        if (to == StoreStatus.PENDING) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.status_invalid", "status");
        }
        if (to == store.getStatus()) {
            return storeDto(store);
        }
        requireUnchanged(from, store.getStatus());
        String reason = null;
        if (to == StoreStatus.APPROVED) {
            store.approve(clock.instant());
            // A link given out while this store was refused must not hand its page to somebody else now (#646).
            samples.revokeLinks(store.getId());
        } else {
            reason = requireReason(request.reason());
            store.setStatus(to);
            store.setStatusNote(reason);
        }
        stores.flush();
        releaseReviewRequests(store);
        audit.record("STORE_" + (to == StoreStatus.APPROVED ? "APPROVED" : to.name()), AuditTargetType.STORE,
                store.getId(), store.getName(), reason, "{\"from\":\"" + from + "\",\"to\":\"" + to + "\"}");
        NotificationKind kind = switch (to) {
            case APPROVED -> NotificationKind.STORE_APPROVED;
            case REJECTED -> NotificationKind.STORE_REJECTED;
            default -> NotificationKind.STORE_BLOCKED;
        };
        String note = reason;
        notifications.notify(store.getOwner(), kind, locale -> new Object[] {store.getName(), note == null ? "" : note},
                null, STORE_LINK);
        return storeDto(store);
    }

    /** The seller check: VERIFIED or REJECTED (reason); 409 as in {@link #changeStoreStatus}. */
    @Transactional
    public AdminStoreDto sellerCheck(long id, SellerCheckRequest request) {
        Store store = stores.findById(id).orElseThrow(ApiException::notFound);
        requireNotOwn(store);
        CheckStatus to = request.decision();
        if (to != CheckStatus.VERIFIED && to != CheckStatus.REJECTED) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.status_invalid", "decision");
        }
        CheckStatus from = store.getSellerStatus();
        locks.lock(store);
        requireUnchanged(from, store.getSellerStatus());
        String reason = to == CheckStatus.REJECTED ? requireReason(request.reason()) : null;
        store.setSellerStatus(to);
        stores.flush();
        releaseReviewRequests(store);
        audit.record(to == CheckStatus.VERIFIED ? "SELLER_VERIFIED" : "SELLER_REJECTED", AuditTargetType.CHECK,
                store.getId(), store.getName(), reason,
                "{\"check\":\"SELLER\",\"from\":\"" + from + "\",\"to\":\"" + to + "\"}");
        String note = reason;
        notifications.notify(store.getOwner(),
                to == CheckStatus.VERIFIED ? NotificationKind.SELLER_VERIFIED : NotificationKind.SELLER_REJECTED,
                locale -> new Object[] {store.getName(), note == null ? "" : note}, null, STORE_LINK);
        return storeDto(store);
    }

    /** Stores whose changed VOEN waits for an admin (#478), oldest first. */
    @Transactional(readOnly = true)
    public PageDto<AdminStoreDto> taxIdChecks(int page, int size) {
        Page<Store> found = stores.findByTaxIdNotNullAndTaxIdChangedAtNotNullAndTaxIdCheckedAtNull(
                pageRequest(page, size, Sort.by("taxIdChangedAt", "id")));
        Map<Long, Long> counts = productCounts(found.map(Store::getId).toList());
        return PageDto.of(found, store -> AdminStoreDto.of(store, counts.getOrDefault(store.getId(), 0L)));
    }

    /** An admin looked the changed VOEN up (#478); 409 {@code conflict} when it is no longer the store's number. */
    @Transactional
    public AdminStoreDto confirmTaxId(long id, TaxIdCheckRequest request) {
        Store store = stores.findById(id).orElseThrow(ApiException::notFound);
        requireNotOwn(store);
        locks.lock(store);
        if (!request.taxId().equals(store.getTaxId())) {
            throw new ApiException(HttpStatus.CONFLICT, "conflict");
        }
        if (store.needsTaxIdCheck()) {
            store.confirmTaxId(clock.instant());
            stores.flush();
            audit.record("STORE_TAX_ID_CONFIRMED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                    "{\"taxId\":\"" + store.getTaxId() + "\"}");
        }
        return storeDto(store);
    }

    // ------------------------------------------------------------------ products

    /**
     * Products in any of {@code statuses} (default IN_REVIEW) that are not deleted. {@code q}: every word is part of
     * the product's names or of the store's name or city (folded, so "uzuk" finds "üzük"). The review queue comes
     * with the longest waiting first, every other list with the newest product first.
     */
    @Transactional(readOnly = true)
    public PageDto<AdminProductDto> products(List<ProductStatus> statuses, String q, int page, int size) {
        Set<ProductStatus> wanted = statuses == null || statuses.isEmpty() ? Set.of(ProductStatus.IN_REVIEW)
                : Set.copyOf(statuses);
        Sort sort = wanted.equals(Set.of(ProductStatus.IN_REVIEW)) ? Sort.by("submittedAt", "id")
                : Sort.by(Sort.Direction.DESC, "id");
        return PageDto.of(products.findAllMatching(ProductSpecifications.moderation(wanted,
                SearchText.words(q, MAX_WORDS)), pageRequest(page, size, sort)), this::productDto);
    }

    @Transactional
    public AdminProductDto decideProduct(long id, ProductDecisionRequest request) {
        Product product = products.findById(id).filter(p -> !p.isDeleted()).orElseThrow(ApiException::notFound);
        Store store = product.getStore();
        requireNotOwn(store);
        // The seller may be editing, hiding or deleting it at the same time (#389).
        locks.lock(product);
        if (product.isDeleted()) {
            throw ApiException.notFound();
        }
        ProductStatus from = product.getStatus();
        Instant now = clock.instant();
        String reason = null;
        NotificationKind kind;
        switch (request.decision()) {
            case APPROVE -> {
                requireStatus(from, ProductStatus.IN_REVIEW);
                if (store.getStatus() != StoreStatus.APPROVED) {
                    throw new ApiException(HttpStatus.CONFLICT, "admin.store_not_approved");
                }
                if (product.getMaterialKind() == MaterialKind.PRECIOUS && !declarations.existsByStoreId(store.getId())) {
                    // #138: a precious product is not published before its seller confirmed the declaration.
                    throw new ApiException(HttpStatus.CONFLICT, "admin.declaration_missing");
                }
                if (product.getExpertiseStatus() == CheckStatus.REJECTED) {
                    // #138: its certificate did not pass; a new one has to be uploaded and reviewed first.
                    throw new ApiException(HttpStatus.CONFLICT, "admin.expertise_rejected");
                }
                boolean first = product.getPublishedAt() == null;
                product.approve(now);
                if (first) {
                    events.publishEvent(new ProductFirstPublished(product.getId(), store.getId()));
                }
                kind = NotificationKind.PRODUCT_APPROVED;
            }
            case RETURN -> {
                requireStatus(from, ProductStatus.IN_REVIEW);
                reason = requireReason(request.reason());
                product.returnToSeller(reason);
                samples.refuseProduct(product.getId());
                kind = NotificationKind.PRODUCT_RETURNED;
            }
            default -> {
                requireStatus(from, ProductStatus.APPROVED);
                reason = requireReason(request.reason());
                product.deactivate(reason);
                samples.refuseProduct(product.getId());
                kind = NotificationKind.PRODUCT_DEACTIVATED;
            }
        }
        products.flush();
        audit.record("PRODUCT_" + switch (request.decision()) {
            case APPROVE -> "APPROVED";
            case RETURN -> "RETURNED";
            default -> "DEACTIVATED";
        }, AuditTargetType.PRODUCT, product.getId(), product.getName().az(), reason,
                "{\"from\":\"" + from + "\",\"to\":\"" + product.getStatus() + "\"}");
        String note = reason;
        notifications.notify(store.getOwner(), kind,
                locale -> new Object[] {product.getName().in(Language.of(locale)), note == null ? "" : note}, null,
                PRODUCTS_LINK);
        return productDto(product);
    }

    // ------------------------------------------------------------------ audit

    /**
     * The audit log, newest first; optionally of one kind of target, or of one target. {@code q} (not with a target
     * id): every word is part of the target's name, the actor or the reason.
     */
    @Transactional(readOnly = true)
    public PageDto<AuditLogDto> auditLog(AuditTargetType targetType, String targetId, String q, int page, int size) {
        PageRequest request = pageRequest(page, size, Sort.unsorted());
        if (targetType != null && targetId != null && !targetId.isBlank()) {
            return PageDto.of(auditLogs.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(targetType, targetId.strip(),
                    request), AuditLogDto::of);
        }
        List<String> types = (targetType == null ? List.of(AuditTargetType.values()) : List.of(targetType)).stream()
                .map(Enum::name).toList();
        return PageDto.of(auditLogs.search(types, String.join(" ", SearchText.words(q, MAX_WORDS)), request),
                AuditLogDto::of);
    }

    // ------------------------------------------------------------------ helpers

    /**
     * Once the store is approved and its seller verified, the products the seller sent meanwhile (V79) go to review;
     * each of them still needs a decision.
     */
    private void releaseReviewRequests(Store store) {
        reviewRequests.release(store, clock.instant());
    }

    private AdminStoreDto storeDto(Store store) {
        return AdminStoreDto.of(store, productCounts(List.of(store.getId())).getOrDefault(store.getId(), 0L));
    }

    private AdminProductDto productDto(Product product) {
        return AdminProductDto.of(product, imageUrls::url);
    }

    /** Products (not deleted, any status) per store, in one statement for a page of stores. */
    private Map<Long, Long> productCounts(List<Long> storeIds) {
        Map<Long, Long> counts = new HashMap<>();
        if (storeIds.isEmpty()) {
            return counts;
        }
        for (Object[] row : products.countLiveByStoreIds(storeIds)) {
            counts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }
        return counts;
    }

    private static PageRequest pageRequest(int page, int size, Sort sort) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.page");
        }
        return PageRequest.of(page, size, sort);
    }

    private static void requireUnchanged(Enum<?> before, Enum<?> now) {
        if (before != now) {
            throw new ApiException(HttpStatus.CONFLICT, "conflict");
        }
    }

    private static void requireStatus(ProductStatus actual, ProductStatus expected) {
        if (actual != expected) {
            throw new ApiException(HttpStatus.CONFLICT, "admin.status_transition");
        }
    }

    private static String requireReason(String reason) {
        String stripped = reason == null ? "" : reason.strip();
        if (stripped.length() < MIN_REASON) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.reason_required", "reason");
        }
        return stripped;
    }

    /** Conflict of interest: an admin does not decide about their own store. */
    private static void requireNotOwn(Store store) {
        if (store.isOwnedBy(CurrentUser.id())) {
            throw new AccessDeniedException("An admin does not moderate their own store");
        }
    }
}
