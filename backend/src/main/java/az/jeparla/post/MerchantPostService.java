package az.jeparla.post;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.error.RateLimitExceededException;
import az.jeparla.common.storage.ImageProbe;
import az.jeparla.common.storage.ImageProbe.ImageInfo;
import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.common.storage.ObjectStorage.PresignedUpload;
import az.jeparla.common.storage.ObjectStorage.StoredObject;
import az.jeparla.common.storage.StagedMp4;
import az.jeparla.common.storage.StagedUploadChangedException;
import az.jeparla.common.storage.VideoProbe;
import az.jeparla.common.storage.VideoProbe.VideoInfo;
import az.jeparla.merchant.ImageUploadKind;
import az.jeparla.merchant.ImageUploadSlot;
import az.jeparla.merchant.ImageUploadSlotRepository;
import az.jeparla.merchant.MerchantImageProperties;
import az.jeparla.merchant.MerchantImageService;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.post.dto.PostMediaOrderRequest;
import az.jeparla.post.dto.StorePostDto;
import az.jeparla.post.dto.StorePostRequest;
import az.jeparla.product.CatalogLocks;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The seller's store posts (#349): one to ten photos or one short video on the store profile, like on Instagram.
 *
 * <p>Files travel like product photos and videos ({@link MerchantImageService}, {@code MerchantVideoService}): a
 * presigned PUT into the private staging area, then the API checks the staged object itself before anything is
 * public (issued for this store, present, within the size limit, its magic numbers or container the type its key
 * names, a video of {@value #VIDEO_MIN_SECONDS} to {@value #VIDEO_MAX_SECONDS} seconds) and only then copies it to
 * the public bucket. A file that fails is deleted. The upload slots are the same table as product uploads (with no
 * product), so the cleanup job deletes uploads that are never published and the daily upload limit of a store
 * counts post files too.
 *
 * <p>Hard limits, the same as frontend/src/lib/merchant/posts.ts: photos JPEG, PNG or WebP of at most 15 MB (as
 * product photos), at most {@value #MAX_PHOTOS} per post; a video MP4 (H.264) of at most 30 MB; a caption of at
 * most 300 characters; per store {@link StorePostProperties}.
 *
 * <p>Ownership: the store is always the signed-in seller's ({@code sub} of the token), never an id from the
 * request; a post of another store is 403, a missing one 404. A BLOCKED store is read-only.
 */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantPostService {

    private static final Logger log = LoggerFactory.getLogger(MerchantPostService.class);

    public static final int MAX_PHOTOS = 10;
    public static final long PHOTO_MAX_BYTES = MerchantImageService.MAX_BYTES;
    public static final long VIDEO_MAX_BYTES = 30L * 1024 * 1024;
    public static final int VIDEO_MIN_SECONDS = 15;
    public static final int VIDEO_MAX_SECONDS = 60;
    /** Half a second of container header slack on both ends, as for product videos (V72 checks the same). */
    static final long MIN_DURATION_MS = VIDEO_MIN_SECONDS * 1000L - 500;
    static final long MAX_DURATION_MS = VIDEO_MAX_SECONDS * 1000L + 500;
    /** Open (not yet published) uploads per store. */
    public static final int MAX_OPEN_PHOTO_UPLOADS = 12;
    public static final int MAX_OPEN_VIDEO_UPLOADS = 3;
    static final String VIDEO_TYPE = VideoProbe.MP4;
    private static final String FILE_NAME = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.";

    private final StoreRepository stores;
    private final StorePostRepository posts;
    private final ImageUploadSlotRepository slots;
    private final ObjectStorage storage;
    private final StorePostViews views;
    private final AuditService audit;
    private final MerchantImageProperties imageProperties;
    private final StorePostProperties properties;
    private final CatalogLocks locks;
    private final Clock clock;
    /** Outlives the rollback of a refused publish. */
    private final TransactionTemplate ownTransaction;

    public MerchantPostService(StoreRepository stores, StorePostRepository posts, ImageUploadSlotRepository slots,
            ObjectStorage storage, StorePostViews views, AuditService audit, MerchantImageProperties imageProperties,
            StorePostProperties properties, CatalogLocks locks, Clock clock,
            PlatformTransactionManager transactions) {
        this.stores = stores;
        this.posts = posts;
        this.slots = slots;
        this.storage = storage;
        this.views = views;
        this.audit = audit;
        this.imageProperties = imageProperties;
        this.properties = properties;
        this.locks = locks;
        this.clock = clock;
        this.ownTransaction = new TransactionTemplate(transactions);
        this.ownTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Result of a publish: {@code created} is false for a double submit that found the post it already is. */
    public record Published(StorePostDto post, boolean created) {
    }

    // ------------------------------------------------------------------ reads

    /** The store's posts, newest first (at most {@link StorePostProperties#maxPerStore}, so not paged). */
    @Transactional(readOnly = true)
    public List<StorePostDto> list() {
        Store store = own();
        return posts.findAllOfStore(store.getId()).stream().map(views::post).toList();
    }

    // ------------------------------------------------------------------ upload

    /**
     * A presigned upload for one file of a post: a JPEG, PNG or WebP photo of at most 15 MB, or an MP4 video of at
     * most 30 MB. 400 {@code merchant.post_media_type} / {@code post_photo_size} / {@code post_video_size}; 409
     * {@code merchant.post_quota} or {@code post_video_quota} when the store has all its posts, 409
     * {@code merchant.post_upload_limit} with too many open uploads; 429 over the daily upload limit of the store.
     */
    @Transactional
    public ImageUploadDto upload(ImageUploadRequest request) {
        Store store = ownWritable();
        String type = request.contentType().strip().toLowerCase(Locale.ROOT);
        ImageUploadKind kind;
        String extension;
        long maxBytes;
        if (type.equals(VIDEO_TYPE)) {
            kind = ImageUploadKind.POST_VIDEO;
            extension = "mp4";
            maxBytes = VIDEO_MAX_BYTES;
        } else if (MerchantImageService.EXTENSIONS.containsKey(type)) {
            kind = ImageUploadKind.POST_PHOTO;
            extension = MerchantImageService.EXTENSIONS.get(type);
            maxBytes = PHOTO_MAX_BYTES;
        } else {
            throw invalid("merchant.post_media_type", "contentType");
        }
        if (request.sizeBytes() > maxBytes) {
            throw invalid(kind == ImageUploadKind.POST_VIDEO ? "merchant.post_video_size" : "merchant.post_photo_size",
                    "sizeBytes");
        }
        // Requests of one store count one after another: two at once cannot both take the last place.
        lock(store);
        requireQuota(store, kind == ImageUploadKind.POST_VIDEO);
        Instant now = clock.instant();
        int maxOpen = kind == ImageUploadKind.POST_VIDEO ? MAX_OPEN_VIDEO_UPLOADS : MAX_OPEN_PHOTO_UPLOADS;
        if (slots.countOpenOfStorePosts(store.getId(), kind, now) >= maxOpen) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.post_upload_limit");
        }
        Instant dayAgo = now.minus(MerchantImageService.DAILY_WINDOW);
        if (slots.countByStoreIdAndCreatedAtAfter(store.getId(), dayAgo) >= imageProperties.dailyUploadsPerStore()) {
            Instant oldest = slots.findFirstByStoreIdAndCreatedAtAfterOrderByCreatedAtAsc(store.getId(), dayAgo)
                    .map(ImageUploadSlot::getCreatedAt).orElse(now);
            log.info("Daily upload limit reached by store {}", store.getId());
            throw new RateLimitExceededException(Math.max(1,
                    Duration.between(now, oldest.plus(MerchantImageService.DAILY_WINDOW)).toSeconds() + 1));
        }
        String key = prefix(store.getId()) + UUID.randomUUID() + "." + extension;
        slots.save(ImageUploadSlot.forStorePost(key, store.getId(), kind, now,
                now.plus(MerchantImageService.UPLOAD_TTL)));
        PresignedUpload upload = storage.presignStagedUpload(key, type, request.sizeBytes(),
                MerchantImageService.UPLOAD_TTL);
        return new ImageUploadDto(key, upload.url(), upload.method(), upload.headers(), upload.expiresAt(), maxBytes);
    }

    // ------------------------------------------------------------------ publish

    /**
     * Publishes a post from uploads of {@link #upload}: one to {@value #MAX_PHOTOS} photos or exactly one video
     * (with an optional poster photo). Every file is checked before anything is public; one failing file fails the
     * post and is deleted. Publishing the same first key again returns the post it already is.
     */
    @Transactional
    public Published create(StorePostRequest request) {
        Store store = ownWritable();
        lock(store);
        List<String> keys = new ArrayList<>(new LinkedHashSet<>(request.keys().stream().map(String::strip).toList()));
        if (keys.isEmpty()) {
            throw invalid("merchant.post_media_empty", "keys");
        }
        Optional<StorePost> existing = posts.findByMediaKey(keys.getFirst());
        if (existing.isPresent()) {
            if (!existing.get().getStore().getId().equals(store.getId())) {
                throw invalid("merchant.post_media_key", "keys");
            }
            return new Published(views.post(existing.get()), false);
        }
        Pattern photoKey = keyPattern(store, "(jpg|png|webp)");
        Pattern videoKey = keyPattern(store, "mp4");
        for (String key : keys) {
            if (!photoKey.matcher(key).matches() && !videoKey.matcher(key).matches()) {
                throw invalid("merchant.post_media_key", "keys");
            }
        }
        long videos = keys.stream().filter(key -> videoKey.matcher(key).matches()).count();
        boolean video = videos > 0;
        if (video && keys.size() > 1) {
            throw invalid("merchant.post_media_mix", "keys");
        }
        if (!video && keys.size() > MAX_PHOTOS) {
            throw invalid("merchant.post_photo_limit", "keys");
        }
        String posterKey = blankToNull(request.posterKey());
        if (posterKey != null && (!video || !photoKey.matcher(posterKey).matches() || keys.contains(posterKey))) {
            throw invalid("merchant.post_poster", "posterKey");
        }
        requireQuota(store, video);

        Instant now = clock.instant();
        StorePost post = new StorePost(store, video ? StorePostMediaType.VIDEO : StorePostMediaType.PHOTO,
                blankToNull(request.caption()), request.isAiGenerated());
        Map<String, StoredObject> checked = new HashMap<>();
        List<ImageUploadSlot> used = new ArrayList<>();
        if (video) {
            String key = keys.getFirst();
            ImageUploadSlot slot = slot(store, key, ImageUploadKind.POST_VIDEO, now);
            StoredObject stored = head(key);
            VideoInfo info = checkVideo(slot, key, stored, now);
            Checked poster = posterKey == null ? null : checkPhoto(store, posterKey, now);
            post.addMedia(new StorePostMedia(key, info.contentType(), stored.sizeBytes(), info.width(),
                    info.height(), (int) info.durationMs(), posterKey, 0));
            checked.put(key, stored);
            used.add(slot);
            if (poster != null) {
                checked.put(posterKey, poster.stored());
                used.add(poster.slot());
            }
        } else {
            for (int i = 0; i < keys.size(); i++) {
                String key = keys.get(i);
                Checked photo = checkPhoto(store, key, now);
                post.addMedia(new StorePostMedia(key, photo.contentType(), photo.stored().sizeBytes(),
                        photo.width(), photo.height(), null, null, i));
                checked.put(key, photo.stored());
                used.add(photo.slot());
            }
        }
        posts.save(post);
        used.forEach(slot -> slot.attached(now));
        posts.flush();
        audit.record("STORE_POST_ADDED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"postId\":" + post.getId() + ",\"mediaType\":\"" + post.getMediaType() + "\",\"files\":"
                        + post.getMedia().size() + ",\"aiGenerated\":" + post.isAiGenerated() + "}");
        checked.forEach(this::publish);
        return new Published(views.post(post), true);
    }

    // ------------------------------------------------------------------ change

    /** Deletes a post of the own store and, after the commit, its files: 403 for another store's post, 404. */
    @Transactional
    public void delete(long postId) {
        Store store = ownWritable();
        StorePost post = owned(store, postId);
        List<String> keys = new ArrayList<>();
        for (StorePostMedia media : post.getMedia()) {
            keys.add(media.getStorageKey());
            if (media.getPosterKey() != null) {
                keys.add(media.getPosterKey());
            }
        }
        posts.delete(post);
        posts.flush();
        audit.record("STORE_POST_REMOVED", AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"postId\":" + postId + ",\"files\":" + keys.size() + "}");
        keys.forEach(this::discardAfterCommit);
    }

    /**
     * Puts the photos of a post in a new order: every media id of the post exactly once (400
     * {@code merchant.post_order} otherwise); 403 for another store's post, 404 for a missing one.
     */
    @Transactional
    public StorePostDto reorder(long postId, PostMediaOrderRequest request) {
        Store store = ownWritable();
        StorePost post = owned(store, postId);
        Map<Long, StorePostMedia> byId = new HashMap<>();
        post.getMedia().forEach(media -> byId.put(media.getId(), media));
        Set<Long> seen = new HashSet<>();
        List<StorePostMedia> ordered = new ArrayList<>();
        for (Long id : request.mediaIds()) {
            StorePostMedia media = byId.get(id);
            if (media == null || !seen.add(id)) {
                throw invalid("merchant.post_order", "mediaIds");
            }
            ordered.add(media);
        }
        if (ordered.size() != byId.size()) {
            throw invalid("merchant.post_order", "mediaIds");
        }
        post.reorder(ordered);
        posts.flush();
        return views.post(post);
    }

    // ------------------------------------------------------------------ ownership and quotas

    /** The signed-in seller's store, or 404 {@code merchant.no_store}. */
    private Store own() {
        return stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
    }

    /** The own store for a change: a BLOCKED store is read-only (403 {@code merchant.store_blocked}). */
    private Store ownWritable() {
        Store store = own();
        requireWritable(store);
        return store;
    }

    private static void requireWritable(Store store) {
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
    }

    /** A post of {@code store}: 404 when it does not exist, 403 when it belongs to another store. */
    private StorePost owned(Store store, long postId) {
        StorePost post = posts.findById(postId).orElseThrow(ApiException::notFound);
        if (!post.getStore().getId().equals(store.getId())) {
            throw new AccessDeniedException("Another store's post");
        }
        return post;
    }

    private void lock(Store store) {
        locks.lock(store);
        requireWritable(store);
    }

    private void requireQuota(Store store, boolean video) {
        if (posts.countOfStore(store.getId()) >= properties.maxPerStore()) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.post_quota");
        }
        if (video && posts.countOfStore(store.getId(), StorePostMediaType.VIDEO) >= properties.maxVideosPerStore()) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.post_video_quota");
        }
    }

    // ------------------------------------------------------------------ checks of the staged files

    /** What the check of a staged photo found. */
    private record Checked(ImageUploadSlot slot, StoredObject stored, String contentType, int width, int height) {
    }

    /** An open upload of {@code kind} issued for this store, not too old: else 400 {@code post_media_missing}. */
    private ImageUploadSlot slot(Store store, String key, ImageUploadKind kind, Instant now) {
        return slots.findByStorageKey(key)
                .filter(s -> s.getStoreId() == store.getId() && s.getKind() == kind && s.isOpen()
                        && now.isBefore(s.getExpiresAt().plus(MerchantImageService.ATTACH_GRACE)))
                .orElseThrow(() -> invalid("merchant.post_media_missing", "keys"));
    }

    private StoredObject head(String key) {
        return storage.headStaged(key).orElseThrow(() -> invalid("merchant.post_media_missing", "keys"));
    }

    /** A JPEG, PNG or WebP of the type its key names, at most 15 MB and {@value MerchantImageService#MAX_SIDE} px. */
    private Checked checkPhoto(Store store, String key, Instant now) {
        ImageUploadSlot slot = slot(store, key, ImageUploadKind.POST_PHOTO, now);
        StoredObject stored = head(key);
        if (stored.sizeBytes() <= 0 || stored.sizeBytes() > PHOTO_MAX_BYTES) {
            refuse(slot, key, now);
            throw invalid("merchant.post_photo_size", "keys");
        }
        String expected = MerchantImageService.EXTENSIONS.entrySet().stream()
                .filter(entry -> key.endsWith("." + entry.getValue())).map(Map.Entry::getKey).findFirst()
                .orElseThrow();
        Optional<ImageInfo> info;
        try {
            info = ImageProbe.probe(storage.readStagedStart(key, stored, ImageProbe.HEADER_BYTES));
        } catch (StagedUploadChangedException e) {
            throw changedAfterCheck(key);
        }
        if (info.isEmpty() || !info.get().contentType().equals(expected)) {
            refuse(slot, key, now);
            throw invalid("merchant.post_media_type", "keys");
        }
        if (info.get().width() > MerchantImageService.MAX_SIDE || info.get().height() > MerchantImageService.MAX_SIDE) {
            refuse(slot, key, now);
            throw invalid("merchant.image_dimensions", "keys");
        }
        return new Checked(slot, stored, expected, info.get().width(), info.get().height());
    }

    /**
     * An MP4 with H.264 of at most 30 MB and {@value #VIDEO_MIN_SECONDS} to {@value #VIDEO_MAX_SECONDS} seconds
     * ({@link VideoProbe} via {@link StagedMp4}: only the box headers, {@code ftyp} and the {@code moov} index are
     * read, never the frames, so memory per check stays bounded whatever the file size).
     */
    private VideoInfo checkVideo(ImageUploadSlot slot, String key, StoredObject stored, Instant now) {
        if (stored.sizeBytes() <= 0 || stored.sizeBytes() > VIDEO_MAX_BYTES) {
            refuse(slot, key, now);
            throw invalid("merchant.post_video_size", "keys");
        }
        Optional<VideoInfo> info;
        try {
            info = StagedMp4.probe(storage, key, stored);
        } catch (StagedUploadChangedException e) {
            throw changedAfterCheck(key);
        }
        if (info.isEmpty() || !info.get().contentType().equals(VIDEO_TYPE)) {
            refuse(slot, key, now);
            throw invalid("merchant.post_media_type", "keys");
        }
        long duration = info.get().durationMs();
        if (duration < MIN_DURATION_MS || duration > MAX_DURATION_MS) {
            refuse(slot, key, now);
            throw invalid("merchant.post_video_duration", "keys");
        }
        return info.get();
    }

    /**
     * A staged file that failed its check: deleted, and its upload closed in a transaction of its own (the refusal
     * rolls this one back), so the seller can try again at once.
     */
    private void refuse(ImageUploadSlot slot, String key, Instant now) {
        discardStaged(key);
        try {
            ownTransaction.executeWithoutResult(status -> slots.markDiscarded(List.of(slot.getId()), now));
        } catch (RuntimeException e) {
            log.warn("Could not close the refused upload {}: {}", key, e.toString());
        }
    }

    /** Copies a checked object to the public bucket; call after the rows are written and flushed. */
    private void publish(String key, StoredObject stored) {
        // Registered before the copy (#158): a copy that succeeded on the server but failed in the client rolls the
        // post back and still removes the public file.
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    discard(key);
                }
            }
        });
        try {
            storage.publishStaged(key, stored);
        } catch (StagedUploadChangedException e) {
            throw changedAfterCheck(key);
        }
    }

    private void discardAfterCommit(String key) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                discard(key);
            }
        });
    }

    private ApiException changedAfterCheck(String key) {
        log.info("Staged post file {} changed after its check", key);
        discardStaged(key);
        return invalid("merchant.post_media_missing", "keys");
    }

    /**
     * Keys are generated by {@link #upload}: {@code stores/<store>/posts/<uuid>.<ext>}. deploy/Caddyfile names this path
     * for the higher body limit of a video (#527).
     */
    static String prefix(long storeId) {
        return "stores/" + storeId + "/posts/";
    }

    private static Pattern keyPattern(Store store, String extensions) {
        return Pattern.compile(Pattern.quote(prefix(store.getId())) + FILE_NAME + extensions);
    }

    /** Best effort: a public file left behind is only storage, never shown (no row points at it). */
    private void discard(String key) {
        try {
            storage.delete(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete stored object {}: {}", key, e.toString());
        }
    }

    /** Best effort: a staged file left behind is private and removed by the cleanup job. */
    private void discardStaged(String key) {
        try {
            storage.deleteStaged(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete staged upload {}: {}", key, e.toString());
        }
    }

    private static ApiException invalid(String code, String field) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, field);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
