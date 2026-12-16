package az.jeparla.merchant;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.product.Product;
import az.jeparla.product.ProductRepository;
import az.jeparla.store.Store;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Products a seller sent to review while the store was still being checked. They are private drafts until the store
 * may submit ({@link MerchantProducts#canSubmit}: approved, seller verified, code accepted); then they go to the
 * normal review with the time the seller sent them, so the longest waiting come first. Nothing is published here.
 */
@Component
public class ReviewRequests {

    private final ProductRepository products;
    private final AuditService audit;
    private final EntityManager entityManager;

    public ReviewRequests(ProductRepository products, AuditService audit, EntityManager entityManager) {
        this.entityManager = entityManager;
        this.products = products;
        this.audit = audit;
    }

    /** Sends the waiting products of {@code store} to review when it may submit now; otherwise does nothing. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void release(Store store, Instant now) {
        // The store before its products, like every other change of them, and read again: another admin may have
        // decided the other half (store approval, seller check) at the same time.
        entityManager.flush();
        entityManager.refresh(store, LockModeType.PESSIMISTIC_WRITE);
        if (!MerchantProducts.canSubmit(store, now)) {
            return;
        }
        for (Product product : products.findReviewRequestedForUpdate(store.getId())) {
            if (product.getImages().isEmpty() || product.getVariants().isEmpty()) {
                // The seller removed the photo or the variant since: a draft to finish.
                product.backToDraft();
                continue;
            }
            product.submitForReview(product.getReviewRequestedAt());
            audit.record("PRODUCT_STATUS_CHANGED", AuditTargetType.PRODUCT, product.getId(), product.getName().az(),
                    null, "{\"from\":\"DRAFT\",\"to\":\"IN_REVIEW\",\"requestedBySeller\":true}");
        }
        products.flush();
    }
}
