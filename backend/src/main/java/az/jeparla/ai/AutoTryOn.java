package az.jeparla.ai;

import az.jeparla.ai.dto.AiJobRequest;
import az.jeparla.ai.dto.AiModelDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.product.FirstOriginalPhotoAttached;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * On-model image by itself (#121): when a product gets its first original photo and {@code jeparla.ai.auto-try-on}
 * is on, a VIRTUAL_TRY_ON job is queued for the seller, with the first library model that fits the product's
 * audience. When the seller picked a model for the photo at upload (#315), the job uses that model and is queued
 * even with the automatic try-on off: the pick is the seller asking for it. It runs after the photo's commit in
 * the seller's own request, so ownership, quota, budget, the model (active, fitting audience) and the provider are
 * checked as for a job the seller starts; when any of them says no, nothing is queued and the photo
 * upload is unaffected. The result still waits for the seller's approval.
 *
 * <p>With no pick at upload, the models the store picked (#496) come next: one job on each of them that fits the
 * product's audience, also with the automatic try-on off, since the store asked for them. A store may pick the
 * whole library (#582), so a photo gets at most {@value #MAX_STORE_JOBS} jobs and the models take turns across
 * products. Each job is queued in its own transaction, so a full quota for the second leaves the first in place.
 */
@Component
class AutoTryOn {

    private static final Logger log = LoggerFactory.getLogger(AutoTryOn.class);

    /** Cost guard (owner's decision): AI images of one first photo, however many models the store picked. */
    static final int MAX_STORE_JOBS = 2;

    private final AiStudioService studio;
    private final AiProperties properties;
    private final TransactionTemplate tx;

    AutoTryOn(AiStudioService studio, AiProperties properties, PlatformTransactionManager transactions) {
        this.studio = studio;
        this.properties = properties;
        this.tx = new TransactionTemplate(transactions);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onFirstOriginalPhoto(FirstOriginalPhotoAttached event) {
        if (!studio.status().configured()) {
            return;
        }
        if (event.tryOnModelId() != null) {
            queue(event, event.tryOnModelId(), "auto-try-on:" + event.imageId());
            return;
        }
        List<Long> storeModels = storeModels(event);
        if (!storeModels.isEmpty()) {
            for (Long modelId : storeModels.subList(0, Math.min(MAX_STORE_JOBS, storeModels.size()))) {
                queue(event, modelId, "store-try-on:" + event.imageId() + ":" + modelId);
            }
            return;
        }
        if (properties.autoTryOn()) {
            queue(event, null, "auto-try-on:" + event.imageId());
        }
    }

    private List<Long> storeModels(FirstOriginalPhotoAttached event) {
        try {
            return tx.execute(status -> studio.storeModelsFor(event.productId(), event.imageId()));
        } catch (ApiException e) {
            log.info("Store AI models of product {} not read: {}", event.productId(), e.getMessage());
            return List.of();
        }
    }

    /** One job; {@code modelId} null takes the first library model that fits. A fixed key per photo and model. */
    private void queue(FirstOriginalPhotoAttached event, Long picked, String key) {
        try {
            tx.executeWithoutResult(status -> {
                Long modelId = picked != null ? picked
                        : studio.models(null, event.productId()).stream().findFirst().map(AiModelDto::id)
                                .orElse(null);
                // A repeated event never queues a second job for the same photo and model.
                studio.create(new AiJobRequest(event.productId(), event.imageId(), AiJobKind.VIRTUAL_TRY_ON,
                        modelId), UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)));
            });
        } catch (ApiException e) {
            // Also the quota (RateLimitExceededException is an ApiException), the budget and a missing provider.
            log.info("Automatic on-model image of product {} not queued: {}", event.productId(), e.getMessage());
        }
    }
}
