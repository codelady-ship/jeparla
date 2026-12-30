package az.jeparla.product;

import az.jeparla.auth.User;
import az.jeparla.common.error.ApiException;
import az.jeparla.contact.ContactPromptStore;
import az.jeparla.contact.dto.ContactPromptDto;
import az.jeparla.product.dto.ProductReportRequest;
import az.jeparla.share.ReferralService;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What visitors send about a listed product (#37): WhatsApp contact clicks (statistics for the
 * merchant dashboard) and complaints about a product or a store for the admin queue (PLAN 5.8). Guests
 * may do both; the controller applies the rate limits. Hidden or unknown products and stores give 404.
 */
@Service
public class ProductFeedbackService {

    /** Click statistics are counted per business day in Azerbaijan. */
    static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    private final ProductCatalogService catalog;
    private final ProductContactClickRepository clicks;
    private final ProductReportRepository reports;
    private final StoreRepository stores;
    private final EntityManager entityManager;
    private final ReferralService referrals;
    private final ContactPromptStore prompts;
    private final Clock clock;

    public ProductFeedbackService(ProductCatalogService catalog, ProductContactClickRepository clicks,
            ProductReportRepository reports, StoreRepository stores, EntityManager entityManager,
            ReferralService referrals, ContactPromptStore prompts, Clock clock) {
        this.catalog = catalog;
        this.clicks = clicks;
        this.reports = reports;
        this.stores = stores;
        this.entityManager = entityManager;
        this.referrals = referrals;
        this.prompts = prompts;
        this.clock = clock;
    }

    /**
     * Counts one WhatsApp click on a listed product and, when the visitor came through a shared store link
     * ({@code referral} names a source, #100), counts it for that source of the store as well.
     */
    @Transactional
    public void contactClick(long productId, ReferralService.Hit referral) {
        contactClick(productId, null, List.of(), referral);
    }

    /**
     * Same as {@link #contactClick(long, ReferralService.Hit)}, and when the buyer picked a ready question
     * (#111) the click is also counted for that question. Nothing about the buyer is stored.
     *
     * @param question the picked question, or null when the client did not say
     * @param answers  answers chosen in the guided message (#361), counted for the store
     */
    @Transactional
    public void contactClick(long productId, ContactQuestion question, List<Long> answers,
            ReferralService.Hit referral) {
        Product product = catalog.requireListed(productId);
        LocalDate today = LocalDate.now(clock.withZone(BAKU));
        clicks.increment(productId, today);
        if (question != null) {
            clicks.incrementQuestion(productId, today, question.name());
        }
        if (!answers.isEmpty()) {
            prompts.countAnswers(product.getStore().getId(), answers, today);
        }
        if (referral != null) {
            referrals.whatsappClick(product.getStore().getId(), referral);
        }
    }

    /** Questions for the guided WhatsApp message about a listed product (#361); none without at least two answers. */
    @Transactional(readOnly = true)
    public List<ContactPromptDto> contactPrompts(long productId) {
        Product product = catalog.requireListed(productId);
        boolean precious = product.getMaterialKind() == MaterialKind.PRECIOUS;
        return prompts.forCategory(product.getCategory().getId()).stream()
                .filter(prompt -> precious || !prompt.preciousOnly())
                .filter(prompt -> prompt.options().size() > 1)
                .map(prompt -> new ContactPromptDto(prompt.id(), prompt.title(), prompt.sizeGuide(), prompt.options()))
                .toList();
    }

    /**
     * Saves a complaint about a listed product.
     *
     * @param reporterId the signed-in user, or null for a guest
     * @return the report id
     */
    @Transactional
    public long report(long productId, ProductReportRequest request, Long reporterId) {
        Product product = catalog.requireListed(productId);
        User reporter = reporterId == null ? null : entityManager.getReference(User.class, reporterId);
        String message = request.message() == null ? "" : request.message().strip();
        return reports.save(new ProductReport(product, reporter, request.reason(), message)).getId();
    }

    /**
     * Saves a complaint about a public (APPROVED) store as a whole; other stores give 404.
     *
     * @param reporterId the signed-in user, or null for a guest
     * @return the report id
     */
    @Transactional
    public long reportStore(long storeId, ProductReportRequest request, Long reporterId) {
        Store store = stores.findById(storeId).filter(s -> s.getStatus() == StoreStatus.APPROVED)
                .orElseThrow(ApiException::notFound);
        User reporter = reporterId == null ? null : entityManager.getReference(User.class, reporterId);
        String message = request.message() == null ? "" : request.message().strip();
        return reports.save(ProductReport.aboutStore(store, reporter, request.reason(), message)).getId();
    }
}
