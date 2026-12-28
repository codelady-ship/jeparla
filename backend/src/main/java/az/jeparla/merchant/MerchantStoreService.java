package az.jeparla.merchant;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.auth.PhoneNumbers;
import az.jeparla.auth.UserRepository;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.i18n.LocalizedText;
import az.jeparla.indexnow.CatalogChangeListener;
import az.jeparla.merchant.dto.JewelerServicesForm;
import az.jeparla.merchant.dto.MerchantDashboardDto;
import az.jeparla.merchant.dto.MerchantStoreDto;
import az.jeparla.merchant.dto.StoreBranchForm;
import az.jeparla.merchant.dto.StoreProfileRequest;
import az.jeparla.merchant.dto.StoreRequest;
import az.jeparla.notification.AdminNotices;
import az.jeparla.notification.NotificationKind;
import az.jeparla.product.CatalogLocks;
import az.jeparla.product.ContactQuestion;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.ProductContactClickRepository;
import az.jeparla.product.ProductRepository;
import az.jeparla.product.ProductStatus;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.SampleStores;
import az.jeparla.store.GeoPoint;
import az.jeparla.store.InstagramHandle;
import az.jeparla.store.SellerCode;
import az.jeparla.store.SellerKind;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.TaxId;
import az.jeparla.store.VideoSharing;
import az.jeparla.verification.CheckStatus;
import az.jeparla.verification.StoreDocumentsRecheck;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The seller's own store (#39): application, profile and dashboard. One store per merchant account; it is
 * always resolved through the signed-in user.
 */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantStoreService {

    static final ZoneId BAKU = ZoneId.of("Asia/Baku");
    /** Dashboard window. */
    static final int DASHBOARD_DAYS = 30;

    private final StoreRepository stores;
    private final MerchantStores merchantStores;
    private final UserRepository users;
    private final ProductRepository products;
    private final ProductContactClickRepository clicks;
    private final AiReviewCounts aiReviews;
    private final AuditService audit;
    private final ReviewRequests reviewRequests;
    private final CatalogLocks locks;
    private final StoreDocumentsRecheck documentsRecheck;
    private final AdminNotices adminNotices;
    private final Clock clock;
    private final CatalogChangeListener catalogChanges;
    private final SampleTakeOver samples;
    private final SampleStores sampleStores;

    public MerchantStoreService(StoreRepository stores, MerchantStores merchantStores, UserRepository users,
            ProductRepository products, ProductContactClickRepository clicks, AiReviewCounts aiReviews,
            AuditService audit, ReviewRequests reviewRequests, CatalogLocks locks,
            StoreDocumentsRecheck documentsRecheck, AdminNotices adminNotices, Clock clock,
            CatalogChangeListener catalogChanges, SampleTakeOver samples,
            SampleStores sampleStores) {
        this.samples = samples;
        this.sampleStores = sampleStores;
        this.adminNotices = adminNotices;
        this.documentsRecheck = documentsRecheck;
        this.locks = locks;
        this.reviewRequests = reviewRequests;
        this.aiReviews = aiReviews;
        this.stores = stores;
        this.merchantStores = merchantStores;
        this.users = users;
        this.products = products;
        this.clicks = clicks;
        this.audit = audit;
        this.clock = clock;
        this.catalogChanges = catalogChanges;
    }

    /**
     * The store application of the /sell wizard: a PENDING store whose seller check is PENDING. A second
     * application is 409 {@code merchant.store_exists}, unless it repeats the Idempotency-Key of the first
     * (a double submit): then the existing store is returned. The VOEN is optional for every kind of store
     * (#638); a number that is given is checked. With the link of a sample page (#646) the store takes that page
     * over; it is a new store in every other way.
     */
    @Transactional
    public Created<MerchantStoreDto> create(StoreRequest request, UUID idempotencyKey) {
        long userId = CurrentUser.id();
        Optional<Store> existing = stores.findByOwnerId(userId);
        if (existing.isPresent()) {
            Store store = existing.get();
            if (idempotencyKey != null && idempotencyKey.equals(store.getIdempotencyKey())) {
                return new Created<>(MerchantStoreDto.of(store), false);
            }
            throw new ApiException(HttpStatus.CONFLICT, "merchant.store_exists");
        }
        String taxId = request.taxIdOrNull();
        if (taxId != null) {
            requireValid(taxId);
            if (TaxId.legalType(taxId) != request.legalType()) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.tax_id_legal_type", "taxId");
            }
        }
        StoreRow page = request.sampleToken() == null || request.sampleToken().isBlank() ? null
                : samples.open(request.sampleToken());
        String slug = page != null && !stores.existsBySlug(page.data().slug()) ? page.data().slug()
                : uniqueSlug(request.name());
        Store store = new Store(users.getReferenceById(userId), slug, request.name().strip(),
                request.city().strip(), request.address().strip(), PhoneNumbers.normalize(request.whatsapp()),
                request.legalType(), taxId);
        store.setSellerKind(request.sellerKind());
        applyProfile(store, request.phone(), request.social(), request.description(), request.openingHours());
        if (page != null) {
            store.setInstagram(page.data().instagram());
            if (store.getDescription() == null) {
                store.setDescription(page.data().description());
            }
        }
        store.setSellerStatus(CheckStatus.PENDING);
        store.setIdempotencyKey(idempotencyKey);
        stores.saveAndFlush(store);
        audit.record("STORE_CREATED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"sellerKind\":\"" + store.getSellerKind() + "\"}");
        adminNotices.tell(NotificationKind.ADMIN_STORE_APPLIED, store.getId(), store.getName());
        if (Boolean.TRUE.equals(request.codeAccepted())) {
            recordCodeAcceptance(store, userId);
        }
        if (page != null) {
            stores.flush();
            samples.hand(page, store, clock.instant());
        }
        return new Created<>(MerchantStoreDto.of(store), true);
    }

    /**
     * The seller accepts the current code of conduct (#107): the wizard checkbox or the yearly confirmation in
     * the cabinet. Each acceptance is kept in store_code_acceptances and in the audit log.
     */
    @Transactional
    public MerchantStoreDto acceptCode() {
        Store store = merchantStores.own();
        locks.lock(store);
        recordCodeAcceptance(store, CurrentUser.id());
        // Products that only waited for this acceptance (V79) go to review now.
        reviewRequests.release(store, clock.instant());
        return MerchantStoreDto.of(store);
    }

    private void recordCodeAcceptance(Store store, long userId) {
        Instant now = clock.instant();
        store.acceptCode(SellerCode.CURRENT_VERSION, SellerCode.CURRENT_TERMS_VERSION, now);
        stores.recordCodeAcceptance(store.getId(), SellerCode.CURRENT_VERSION, SellerCode.CURRENT_TERMS_VERSION,
                now, userId);
        audit.record("SELLER_CODE_ACCEPTED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"version\":" + SellerCode.CURRENT_VERSION + ",\"termsVersion\":"
                        + SellerCode.CURRENT_TERMS_VERSION + "}");
    }

    /** The seller closed the cabinet's first-visit guide (#301): not shown again on any device. */
    @Transactional
    public MerchantStoreDto dismissGuide() {
        Store store = merchantStores.own();
        store.dismissGuide(clock.instant());
        return MerchantStoreDto.of(store);
    }

    /**
     * Whether Jeparla may share videos of the store's pieces (#611); a real change is audited. With
     * {@code onlyIfUnanswered} an earlier answer stays, so a page opened before never undoes a refusal.
     */
    @Transactional
    public MerchantStoreDto answerVideoSharing(VideoSharing answer, boolean onlyIfUnanswered) {
        Store store = merchantStores.own();
        locks.lock(store);
        boolean keep = onlyIfUnanswered && store.getVideoSharing() != null;
        if (!keep && store.getVideoSharing() != answer) {
            store.answerVideoSharing(answer, clock.instant());
            audit.record("VIDEO_SHARING_ANSWERED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                    "{\"answer\":\"" + answer + "\"}");
        }
        return MerchantStoreDto.of(store);
    }

    @Transactional(readOnly = true)
    public MerchantStoreDto get() {
        return MerchantStoreDto.of(merchantStores.own());
    }

    /**
     * Profile changes. A seller kind change must keep every listed product allowed (a FASHION store has no
     * PRECIOUS product and the other way round) and a store whose documents were checked stays PRECIOUS or
     * MIXED: 409 {@code merchant.seller_kind_conflict}.
     */
    @Transactional
    public MerchantStoreDto update(StoreProfileRequest request) {
        Store store = merchantStores.ownWritable();
        SellerKind kind = request.sellerKind();
        if (request.taxId() != null || request.branches() != null) {
            // An admin may be deciding the store's documents (#389): the store row first, then its documents. Two saves
            // of the branches at once would leave a gap in their positions, and the list could not be read (#487).
            locks.lock(store);
            MerchantStores.requireWritable(store);
        }
        if (request.taxId() != null) {
            changeTaxId(store, request.taxId().isEmpty() ? null : request.taxId());
        }
        if (kind != store.getSellerKind()) {
            for (MaterialKind material : MaterialKind.values()) {
                if (!kind.allows(material) && products.countLiveByStoreIdAndMaterialKind(store.getId(), material) > 0) {
                    throw new ApiException(HttpStatus.CONFLICT, "merchant.seller_kind_conflict", "sellerKind");
                }
            }
            if (!kind.sellsPrecious() && store.getDocumentsStatus() != CheckStatus.NONE) {
                throw new ApiException(HttpStatus.CONFLICT, "merchant.seller_kind_conflict", "sellerKind");
            }
            store.setSellerKind(kind);
        }
        store.setName(request.name().strip());
        store.setWhatsapp(PhoneNumbers.normalize(request.whatsapp()));
        store.setCity(request.city().strip());
        store.setAddress(request.address().strip());
        applyProfile(store, request.phone(), request.social(), request.description(), request.openingHours());
        if (request.splitLaborMarkup() != null) {
            store.setSplitLaborMarkup(request.splitLaborMarkup());
        }
        if (request.services() != null) {
            store.setServices(request.services());
        }
        if (request.returnPolicy() != null) {
            store.setReturnPolicy(request.returnPolicy());
        }
        if (request.legalName() != null) {
            store.setLegalName(request.legalName());
        }
        if (request.instagram() != null) {
            store.setInstagram(request.instagram().isBlank() ? null : InstagramHandle.parse(request.instagram())
                    .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "merchant.instagram_invalid",
                            "instagram")));
        }
        boolean branchesChanged = false;
        if (request.contactName() != null) {
            store.setContactName(request.contactName());
        }
        if (request.branches() != null) {
            branchesChanged = store.setBranches(request.branches().stream().map(StoreBranchForm::toBranch).toList());
        }
        if (request.madeToOrder() != null) {
            store.declareMadeToOrder(request.madeToOrder().offered(), request.madeToOrder().days());
        }
        if (request.jewelerServices() != null) {
            JewelerServicesForm jeweler = request.jewelerServices();
            store.declareJewelerServices(jeweler.buys(), jeweler.repairs(), jeweler.makes(), jeweler.contactName(),
                    PhoneNumbers.normalize(jeweler.contactPhone()));
        }
        GeoPoint location = location(request);
        if (location != null) {
            store.setGeo(location.latitude(), location.longitude());
        }
        stores.flush();
        if (branchesChanged) {
            stores.touch(store.getId());
            catalogChanges.branchesChanged(store);
        }
        audit.record("STORE_UPDATED", AuditTargetType.STORE, store.getId(), store.getName(), null, null);
        return MerchantStoreDto.of(store);
    }

    private static void requireValid(String taxId) {
        if (!TaxId.isValid(taxId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.tax_id_invalid", "taxId");
        }
    }

    /** A number that did not change is left alone, also one from before the check (#469). */
    private void changeTaxId(Store store, String taxId) {
        String before = store.getTaxId();
        if (Objects.equals(before, taxId)) {
            return;
        }
        if (taxId != null) {
            requireValid(taxId);
        }
        store.changeTaxId(taxId, clock.instant());
        documentsRecheck.request(store);
        audit.record("STORE_TAX_ID_CHANGED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"from\":" + json(before) + ",\"to\":" + json(taxId) + "}");
    }

    /** Digits or null only. */
    private static String json(String digits) {
        return digits == null ? "null" : "\"" + digits + "\"";
    }

    /**
     * The location the seller gave (#116): a map link first, else both coordinates; null keeps the saved one.
     * A link without coordinates (a short link) is 400 {@code merchant.map_link}.
     */
    private static GeoPoint location(StoreProfileRequest request) {
        if (request.mapLink() != null && !request.mapLink().isBlank()) {
            return GeoPoint.fromMapLink(request.mapLink())
                    .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "merchant.map_link", "mapLink"));
        }
        if (request.latitude() == null && request.longitude() == null) {
            return null;
        }
        if (request.latitude() == null || request.longitude() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.coordinates", "latitude");
        }
        return new GeoPoint(request.latitude(), request.longitude());
    }

    /** Product counts per status, WhatsApp clicks of the last 30 days and AI results awaiting approval. */
    @Transactional(readOnly = true)
    public MerchantDashboardDto dashboard() {
        Store store = merchantStores.own();
        Map<ProductStatus, Long> counts = new EnumMap<>(ProductStatus.class);
        for (ProductStatus status : ProductStatus.values()) {
            counts.put(status, 0L);
        }
        for (Object[] row : products.countByStatusForStore(store.getId())) {
            counts.put((ProductStatus) row[0], (Long) row[1]);
        }
        LocalDate from = LocalDate.now(clock.withZone(BAKU)).minusDays(DASHBOARD_DAYS - 1L);
        Map<ContactQuestion, Long> byQuestion = new EnumMap<>(ContactQuestion.class);
        for (ContactQuestion question : ContactQuestion.values()) {
            byQuestion.put(question, 0L);
        }
        for (Object[] row : clicks.sumByQuestionForStoreSince(store.getId(), from)) {
            byQuestion.put(ContactQuestion.valueOf((String) row[0]), ((Number) row[1]).longValue());
        }
        return new MerchantDashboardDto(null, clicks.sumByStoreSince(store.getId(), from), byQuestion, counts,
                aiReviews.total(store.getId()));
    }

    private static void applyProfile(Store store, String phone, String social, String description,
            String openingHours) {
        store.setPhone(phone == null || phone.isBlank() ? null : PhoneNumbers.normalize(phone));
        store.setSocial(blankToNull(social));
        String text = blankToNull(description);
        store.setDescription(text == null ? null : LocalizedText.of(text, null, null));
        store.setOpeningHours(blankToNull(openingHours));
    }

    /** The name's slug, or the slug with a random suffix when another store or a sample page has it. */
    private String uniqueSlug(String name) {
        String base = Slugs.of(name, 100, "store");
        return stores.existsBySlug(base) || sampleStores.slugTaken(base) ? Slugs.withSuffix(base, 6) : base;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
