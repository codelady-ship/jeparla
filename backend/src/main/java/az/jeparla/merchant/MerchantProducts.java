package az.jeparla.merchant;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.intake.IntakeService;
import az.jeparla.notification.AdminNotices;
import az.jeparla.notification.NotificationKind;
import az.jeparla.product.CatalogLocks;
import az.jeparla.product.Product;
import az.jeparla.product.ProductAccess;
import az.jeparla.product.ProductRepository;
import az.jeparla.product.ProductStatus;
import az.jeparla.store.SellerCode;
import az.jeparla.store.Store;
import az.jeparla.store.StoreStatus;
import az.jeparla.verification.CheckStatus;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

/**
 * Shared steps of the merchant product services: the seller's product by id (ownership) and what a change
 * does to its status. Call inside the {@code @Transactional} service method.
 */
@Component
public class MerchantProducts {

    private final ProductAccess access;
    private final ProductRepository products;
    private final CatalogLocks locks;
    private final AdminNotices adminNotices;
    private final IntakeService intake;

    MerchantProducts(ProductAccess access, ProductRepository products, CatalogLocks locks,
            AdminNotices adminNotices, IntakeService intake) {
        this.adminNotices = adminNotices;
        this.intake = intake;
        this.access = access;
        this.products = products;
        this.locks = locks;
    }

    /** The seller's product, not deleted: 403 another seller's, 404 missing or deleted. */
    public Product owned(long productId) {
        Product product = access.requireOwner(productId);
        if (product.isDeleted()) {
            throw ApiException.notFound();
        }
        return product;
    }

    /** {@link #owned} for a change: the product of a BLOCKED store is read-only. */
    public Product ownedWritable(long productId) {
        Product product = owned(productId);
        MerchantStores.requireWritable(product.getStore());
        return product;
    }

    /**
     * After a change: when what is sold changed, an APPROVED product is reviewed again (or becomes a draft
     * when its seller can no longer submit) and a hidden or deactivated product becomes a draft. The admins hear
     * about a review that starts a new batch ({@link IntakeService}).
     */
    public void afterChange(Product product, boolean content, Instant now) {
        if (!content) {
            return;
        }
        if (product.getStatus() == ProductStatus.APPROVED) {
            if (canSubmit(product.getStore(), now)) {
                boolean waited = intake.lockAndCheck(product.getStore().getId());
                product.submitForReview(now);
                intake.changed(product.getStore(), waited, now);
                adminNotices.tell(NotificationKind.ADMIN_PRODUCTS_SENT, product.getStore().getId(),
                        product.getStore().getName());
            } else {
                product.backToDraft();
            }
        } else if (product.getStatus() == ProductStatus.INACTIVE) {
            product.backToDraft();
        }
    }

    /**
     * A product that waits for the Jeparla team, for an admin who adds a studio photo (#646): a draft or in review, of
     * another person's store that is not blocked. 409 {@code merchant.not_waiting} otherwise: a photo on a published
     * product would go live without a review.
     */
    public Product waiting(long productId) {
        Product product = products.findById(productId).filter(found -> !found.isDeleted())
                .orElseThrow(ApiException::notFound);
        if (product.getStore().isOwnedBy(CurrentUser.id())) {
            throw new AccessDeniedException("An admin does not prepare their own store");
        }
        MerchantStores.requireWritable(product.getStore());
        requireWaiting(product);
        return product;
    }

    /** Again after the lock: the product may have been approved meanwhile. */
    static void requireWaiting(Product product) {
        if (product.getStatus() != ProductStatus.DRAFT && product.getStatus() != ProductStatus.IN_REVIEW) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.not_waiting");
        }
    }

    /** {@link #ownedWritable}, locked as in {@link #lockStore}: for every change of the product row. */
    public Product ownedLocked(long productId) {
        Product product = ownedWritable(productId);
        lockStore(product);
        return product;
    }

    /**
     * Locks the product's store and then the product until the end of the transaction ({@link CatalogLocks}) and reads
     * both again, so concurrent requests of one store take turns and none works on old values (#389). A product
     * deleted or a store blocked while this request waited is refused as in {@link #ownedWritable}.
     */
    public void lockStore(Product product) {
        locks.lock(product);
        if (product.isDeleted()) {
            throw ApiException.notFound();
        }
        MerchantStores.requireWritable(product.getStore());
    }

    public void flush() {
        products.flush();
    }

    /**
     * Only an approved store whose seller is verified (PLAN 5.6, 5.9) and who accepted the current seller code of
     * conduct within the last year (#107) sends products to review.
     */
    static boolean canSubmit(Store store, Instant now) {
        return isVerified(store) && SellerCode.isAccepted(store, now);
    }

    /** {@link #canSubmit} with the reason: 409 merchant.seller_not_verified or merchant.code_not_accepted. */
    static void requireCanSubmit(Store store, Instant now) {
        if (!isVerified(store)) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.seller_not_verified");
        }
        requireCodeAccepted(store, now);
    }

    /**
     * The store is not verified yet, but it can be: the Jeparla team is still checking it (PLAN 5.9). Its products
     * stay drafts; the seller may ask for their review already ({@link Product#requestReview}).
     */
    static boolean isBeingChecked(Store store) {
        return !isVerified(store) && store.getSellerStatus() != CheckStatus.REJECTED
                && (store.getStatus() == StoreStatus.PENDING || store.getStatus() == StoreStatus.APPROVED);
    }

    /** 409 merchant.code_not_accepted without a valid acceptance of the seller code (#107). */
    static void requireCodeAccepted(Store store, Instant now) {
        if (!SellerCode.isAccepted(store, now)) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.code_not_accepted");
        }
    }

    private static boolean isVerified(Store store) {
        return store.getStatus() == StoreStatus.APPROVED && store.getSellerStatus() == CheckStatus.VERIFIED;
    }
}
