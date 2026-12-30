package az.jeparla.sample;

import az.jeparla.admin.AuditDetails;
import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.PhoneNumbers;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.storage.ImageProbe.ImageInfo;
import az.jeparla.common.storage.VideoProbe.VideoInfo;
import az.jeparla.merchant.Slugs;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.sample.SampleRows.ProductRow;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.dto.AdminSampleStoreDto;
import az.jeparla.sample.dto.SampleImageAttachRequest;
import az.jeparla.sample.dto.SampleLinkDto;
import az.jeparla.sample.dto.SampleStoreRequest;
import az.jeparla.sample.dto.SampleVideoAttachRequest;
import az.jeparla.store.InstagramHandle;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** What an admin does with the sample store pages (#646): every change is audited. */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminSampleService {

    private final SampleStores samples;
    private final SampleViews views;
    private final SampleFiles files;
    private final SampleLinks links;
    private final SampleRemoval removal;
    private final StoreRepository stores;
    private final AuditService audit;
    private final TransactionTemplate tx;

    public AdminSampleService(SampleStores samples, SampleViews views, SampleFiles files, SampleLinks links,
            SampleRemoval removal, StoreRepository stores, AuditService audit, PlatformTransactionManager transactions) {
        this.samples = samples;
        this.views = views;
        this.files = files;
        this.links = links;
        this.removal = removal;
        this.stores = stores;
        this.audit = audit;
        this.tx = new TransactionTemplate(transactions);
    }

    @Transactional(readOnly = true)
    public List<AdminSampleStoreDto> list() {
        return samples.all().stream().map(views::admin).toList();
    }

    @Transactional
    public AdminSampleStoreDto create(SampleStoreRequest request) {
        String slug = Slugs.of(request.name(), 100, "store");
        if (samples.slugTaken(slug) || stores.existsBySlug(slug)) {
            throw new ApiException(HttpStatus.CONFLICT, "sample.exists", "name");
        }
        String instagram = InstagramHandle.parse(request.instagram()).orElseThrow(
                () -> new ApiException(HttpStatus.BAD_REQUEST, "merchant.instagram_invalid", "instagram"));
        String whatsapp = null;
        if (request.whatsapp() != null && !request.whatsapp().isBlank()) {
            whatsapp = PhoneNumbers.normalize(request.whatsapp());
            if (whatsapp == null) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "sample.phone_invalid", "whatsapp");
            }
        }
        long id = samples.insert(new StoreData(slug, request.name().strip(), instagram, whatsapp,
                blankToNull(request.city()), blankToNull(request.address()), request.kind(), null, null, null,
                null));
        audit.record("SAMPLE_STORE_CREATED", AuditTargetType.SAMPLE_STORE, id, request.name().strip(), null, null);
        return views.admin(locked(id));
    }

    /** Shows the page on the site or hides it. A page without a single photo is not shown. */
    @Transactional
    public AdminSampleStoreDto show(long id, boolean open, boolean draft) {
        StoreRow row = locked(id);
        SampleStatus status = open ? SampleStatus.OPEN : draft ? SampleStatus.DRAFT : SampleStatus.HIDDEN;
        if (row.status() != status) {
            if (open && views.page(row).products().isEmpty()) {
                throw new ApiException(HttpStatus.CONFLICT, "sample.empty");
            }
            samples.setStatus(id, status);
            audit.record(open ? "SAMPLE_STORE_OPENED" : "SAMPLE_STORE_HIDDEN", AuditTargetType.SAMPLE_STORE, id,
                    row.data().name(), null, null);
        }
        return views.admin(locked(id));
    }

    /** Leaves one product out of the page or shows it again; the import keeps the admin's decision. */
    @Transactional
    public AdminSampleStoreDto showProduct(long id, long productId, boolean open) {
        StoreRow row = locked(id);
        ProductRow product = samples.product(productId).filter(p -> p.sampleStoreId() == id)
                .orElseThrow(ApiException::notFound);
        if (open && samples.images(id).stream().noneMatch(i -> i.productId() == productId)) {
            // It waits for a photo (#735): shown, it would leave a page with nothing on it.
            throw new ApiException(HttpStatus.CONFLICT, "sample.empty");
        }
        SampleHidden hiddenBy = open ? null : SampleHidden.ADMIN;
        if (product.hiddenBy() != hiddenBy) {
            samples.hideProduct(productId, hiddenBy);
            audit.record(open ? "SAMPLE_PRODUCT_SHOWN" : "SAMPLE_PRODUCT_HIDDEN", AuditTargetType.SAMPLE_STORE, id,
                    row.data().name(), null, AuditDetails.of("ref", product.data().ref()));
        }
        return views.admin(row);
    }

    /** Takes one product off the page for good, with its photos and video: an import is undone this way. */
    @Transactional
    public void deleteProduct(long id, long productId) {
        StoreRow row = locked(id);
        ProductRow product = samples.product(productId).filter(p -> p.sampleStoreId() == id)
                .orElseThrow(ApiException::notFound);
        if (row.claimedAt() != null) {
            throw new ApiException(HttpStatus.CONFLICT, "sample.claimed");
        }
        files.deleteAfterCommit(samples.images(id).stream().filter(i -> i.productId() == productId).toList());
        files.deleteVideosAfterCommit(samples.videos(id).stream().filter(v -> v.productId() == productId).toList());
        samples.deleteProduct(productId);
        audit.record("SAMPLE_PRODUCT_DELETED", AuditTargetType.SAMPLE_STORE, id, row.data().name(), null,
                AuditDetails.of("ref", product.data().ref()));
    }

    /** For good, with the photos, videos and requests. What an approved store took over is its own and stays. */
    @Transactional
    public void delete(long id) {
        removal.remove(locked(id));
    }

    /**
     * A new take-over link; the one before it stops working. A page that was taken over gets one only after an admin
     * refused that store: somebody else may have used the link.
     */
    @Transactional
    public SampleLinkDto issueLink(long id) {
        StoreRow row = locked(id);
        boolean refused = samples.claimOf(row).map(claim -> claim.storeStatus() == StoreStatus.REJECTED).orElse(true);
        if (!refused) {
            throw new ApiException(HttpStatus.CONFLICT, "sample.claimed");
        }
        SampleLinkDto link = links.issue(id);
        audit.record("SAMPLE_LINK_ISSUED", AuditTargetType.SAMPLE_STORE, id, row.data().name(), null, null);
        return link;
    }

    @Transactional
    public AdminSampleStoreDto revokeLink(long id) {
        StoreRow row = locked(id);
        if (row.linkExpiresAt() != null) {
            samples.setLink(id, null, null);
            audit.record("SAMPLE_LINK_REVOKED", AuditTargetType.SAMPLE_STORE, id, row.data().name(), null, null);
        }
        return views.admin(locked(id));
    }

    /** The admin has dealt with a request: it is deleted with the phone number in it. */
    @Transactional
    public AdminSampleStoreDto closeRequest(long id, long requestId) {
        StoreRow row = locked(id);
        if (samples.deleteRequest(id, requestId)) {
            audit.record("SAMPLE_REQUEST_CLOSED", AuditTargetType.SAMPLE_STORE, id, row.data().name(), null, null);
        }
        return views.admin(row);
    }

    // ------------------------------------------------------------------ photos

    @Transactional(readOnly = true)
    public ImageUploadDto upload(long productId, ImageUploadRequest request) {
        return files.upload(product(productId).sampleStoreId(), request);
    }

    /** Checks and publishes an uploaded photo outside a transaction, then saves it. */
    public void attach(long productId, SampleImageAttachRequest request) {
        long sampleStoreId = tx.execute(status -> product(productId).sampleStoreId());
        String key = request.key().strip();
        boolean saved = false;
        try {
            ImageInfo info = files.publish(sampleStoreId, key, request.sha256(), !request.aiGenerated());
            saved = Boolean.TRUE.equals(tx.execute(status -> {
                // The page may be deleted or taken over meanwhile.
                StoreRow row = locked(sampleStoreId);
                product(productId);
                if (row.claimedAt() != null) {
                    throw new ApiException(HttpStatus.CONFLICT, "sample.claimed");
                }
                if (!samples.insertImage(productId, request.position(), request.sha256(), key, info,
                        request.aiGenerated())) {
                    return false;
                }
                files.saved(key);
                return true;
            }));
        } finally {
            if (!saved) {
                files.discard(key);
            }
        }
    }

    @Transactional(readOnly = true)
    public ImageUploadDto uploadVideo(long productId, ImageUploadRequest request) {
        return files.uploadVideo(product(productId).sampleStoreId(), request);
    }

    /** The same as {@link #attach} for the product's video. */
    public void attachVideo(long productId, SampleVideoAttachRequest request) {
        long sampleStoreId = tx.execute(status -> product(productId).sampleStoreId());
        String key = request.key().strip();
        boolean saved = false;
        try {
            VideoInfo info = files.publishVideo(sampleStoreId, key, request.sha256());
            saved = Boolean.TRUE.equals(tx.execute(status -> {
                StoreRow row = locked(sampleStoreId);
                product(productId);
                if (row.claimedAt() != null) {
                    throw new ApiException(HttpStatus.CONFLICT, "sample.claimed");
                }
                if (!samples.insertVideo(productId, request.sha256(), key, info, request.aiGenerated())) {
                    return false;
                }
                files.saved(key);
                return true;
            }));
        } finally {
            if (!saved) {
                files.discard(key);
            }
        }
    }

    private ProductRow product(long productId) {
        return samples.product(productId).orElseThrow(ApiException::notFound);
    }

    private StoreRow locked(long id) {
        return samples.lock(id).orElseThrow(ApiException::notFound);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
