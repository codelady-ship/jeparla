package az.jeparla.sample;

import az.jeparla.common.error.ApiException;
import az.jeparla.common.storage.ImageProbe;
import az.jeparla.common.storage.ImageProbe.ImageInfo;
import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.common.storage.ObjectStorage.PresignedUpload;
import az.jeparla.common.storage.ObjectStorage.StoredObject;
import az.jeparla.common.storage.StagedUploadChangedException;
import az.jeparla.common.storage.VideoProbe;
import az.jeparla.common.storage.VideoProbe.VideoInfo;
import az.jeparla.merchant.MerchantDraftService;
import az.jeparla.merchant.MerchantImageService;
import az.jeparla.merchant.MerchantVideoService;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.VideoRow;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Photo and video files of the sample pages: the same presigned upload and the same check of the stored file as product photos
 * and videos.
 * An original is kept in the private bucket too, under the same key: it becomes a photo draft when the store joins.
 */
@Component
class SampleFiles {

    private static final String PDF = "samples/pdf/";
    /** Photos taken out of a catalog PDF, before it is known whose they are. */
    private static final String FROM_PDF = PDF + "photos/";

    private final ObjectStorage storage;
    private final SampleFileDeletions deletions;

    SampleFiles(ObjectStorage storage, SampleFileDeletions deletions) {
        this.storage = storage;
        this.deletions = deletions;
    }

    ImageUploadDto upload(long sampleStoreId, ImageUploadRequest request) {
        String type = request.contentType().strip().toLowerCase(Locale.ROOT);
        String extension = MerchantImageService.EXTENSIONS.get(type);
        if (extension == null) {
            throw invalid("merchant.image_type", "contentType");
        }
        if (request.sizeBytes() > MerchantImageService.MAX_BYTES) {
            throw invalid("merchant.image_size", "sizeBytes");
        }
        String key = prefix(sampleStoreId) + UUID.randomUUID() + "." + extension;
        PresignedUpload upload = storage.presignStagedUpload(key, type, request.sizeBytes(),
                MerchantImageService.UPLOAD_TTL);
        return new ImageUploadDto(key, upload.url(), upload.method(), upload.headers(), upload.expiresAt(),
                MerchantImageService.MAX_BYTES);
    }

    ImageUploadDto uploadPdf(ImageUploadRequest request) {
        if (!request.contentType().strip().equalsIgnoreCase("application/pdf")) {
            throw invalid("merchant.pdf_type", "contentType");
        }
        if (request.sizeBytes() > MerchantDraftService.MAX_PDF_BYTES) {
            throw invalid("merchant.pdf_size", "sizeBytes");
        }
        String key = PDF + UUID.randomUUID() + ".pdf";
        PresignedUpload upload = storage.presignStagedUpload(key, "application/pdf", request.sizeBytes(),
                MerchantImageService.UPLOAD_TTL);
        return new ImageUploadDto(key, upload.url(), upload.method(), upload.headers(), upload.expiresAt(),
                MerchantDraftService.MAX_PDF_BYTES);
    }

    /** The uploaded PDF, which is deleted: it is read once. */
    byte[] takePdf(String key) {
        if (!Pattern.matches(PDF + "[0-9a-f-]{36}\\.pdf", key)) {
            throw invalid("merchant.pdf_key", "key");
        }
        StoredObject stored = storage.headStaged(key).orElseThrow(() -> invalid("merchant.pdf_missing", "key"));
        try {
            if (stored.sizeBytes() <= 0 || stored.sizeBytes() > MerchantDraftService.MAX_PDF_BYTES) {
                throw invalid("merchant.pdf_size", "key");
            }
            return storage.readStagedStart(key, stored, (int) stored.sizeBytes());
        } catch (StagedUploadChangedException e) {
            throw invalid("merchant.pdf_missing", "key");
        } finally {
            storage.deleteStaged(key);
        }
    }

    /** A photo of the PDF waits like an uploaded one until it is attached to its product. */
    String stagePdfPhoto(byte[] jpeg) {
        String key = FROM_PDF + UUID.randomUUID() + ".jpg";
        storage.putStaged(key, jpeg, "image/jpeg");
        return key;
    }

    /**
     * Checks the uploaded file and publishes it; whatever is refused is deleted. Then {@link #saved} or {@link #discard},
     * also after an exception.
     */
    ImageInfo publish(long sampleStoreId, String key, String sha256, boolean keepPrivate) {
        if (!Pattern.matches(Pattern.quote(prefix(sampleStoreId)) + "[0-9a-f-]{36}\\.(jpg|png|webp)", key)
                && !Pattern.matches(FROM_PDF + "[0-9a-f-]{36}\\.jpg", key)) {
            throw invalid("merchant.image_key", "key");
        }
        StoredObject stored = storage.headStaged(key).orElseThrow(() -> invalid("merchant.image_missing", "key"));
        try {
            if (stored.sizeBytes() <= 0 || stored.sizeBytes() > MerchantImageService.MAX_BYTES) {
                throw invalid("merchant.image_size", "key");
            }
            String expected = MerchantImageService.EXTENSIONS.entrySet().stream()
                    .filter(entry -> key.endsWith("." + entry.getValue())).map(Map.Entry::getKey).findFirst()
                    .orElseThrow();
            ImageInfo info = ImageProbe.probe(storage.readStagedStart(key, stored, ImageProbe.HEADER_BYTES))
                    .filter(found -> found.contentType().equals(expected))
                    .orElseThrow(() -> invalid("merchant.image_type", "key"));
            if (info.width() > MerchantImageService.MAX_SIDE || info.height() > MerchantImageService.MAX_SIDE) {
                throw invalid("merchant.image_dimensions", "key");
            }
            if (!storage.sha256Staged(key, stored).equals(sha256)) {
                throw invalid("sample.image_changed", "key");
            }
            deletions.publishing(key, keepPrivate);
            if (keepPrivate) {
                storage.keepStagedPrivate(key, stored);
                storage.publishPrivate(key, key);
            } else {
                storage.publishStaged(key, stored);
            }
            return info;
        } catch (StagedUploadChangedException e) {
            storage.deleteStaged(key);
            throw invalid("merchant.image_missing", "key");
        } catch (ApiException e) {
            storage.deleteStaged(key);
            throw e;
        }
    }

    /** Like {@link #upload}, with the types and the size of a product video. */
    ImageUploadDto uploadVideo(long sampleStoreId, ImageUploadRequest request) {
        String type = request.contentType().strip().toLowerCase(Locale.ROOT);
        String extension = MerchantVideoService.EXTENSIONS.get(type);
        if (extension == null) {
            throw invalid("merchant.video_type", "contentType");
        }
        if (request.sizeBytes() > MerchantVideoService.MAX_BYTES) {
            throw invalid("merchant.video_size", "sizeBytes");
        }
        String key = prefix(sampleStoreId) + "video/" + UUID.randomUUID() + "." + extension;
        PresignedUpload upload = storage.presignStagedUpload(key, type, request.sizeBytes(),
                MerchantImageService.UPLOAD_TTL);
        return new ImageUploadDto(key, upload.url(), upload.method(), upload.headers(), upload.expiresAt(),
                MerchantVideoService.MAX_BYTES);
    }

    /** The checks of a product video (container, codec, length), then public; whatever is refused is deleted. */
    VideoInfo publishVideo(long sampleStoreId, String key, String sha256) {
        if (!Pattern.matches(Pattern.quote(prefix(sampleStoreId)) + "video/[0-9a-f-]{36}\\.(mp4|webm)", key)) {
            throw invalid("merchant.video_key", "key");
        }
        StoredObject stored = storage.headStaged(key).orElseThrow(() -> invalid("merchant.video_missing", "key"));
        try {
            if (stored.sizeBytes() <= 0 || stored.sizeBytes() > MerchantVideoService.MAX_BYTES) {
                throw invalid("merchant.video_size", "key");
            }
            VideoInfo info = VideoProbe.probe(storage.readStagedStart(key, stored, (int) stored.sizeBytes()))
                    .filter(found -> key.endsWith("." + MerchantVideoService.EXTENSIONS.get(found.contentType())))
                    .orElseThrow(() -> invalid("merchant.video_type", "key"));
            if (info.durationMs() <= 0 || info.durationMs() > MerchantVideoService.MAX_DURATION_MS) {
                throw invalid("merchant.video_duration", "key");
            }
            if (!storage.sha256Staged(key, stored).equals(sha256)) {
                throw invalid("sample.video_changed", "key");
            }
            deletions.publishing(key, false);
            storage.publishStaged(key, stored);
            return info;
        } catch (StagedUploadChangedException e) {
            storage.deleteStaged(key);
            throw invalid("merchant.video_missing", "key");
        } catch (ApiException e) {
            storage.deleteStaged(key);
            throw e;
        }
    }

    /** Call with the rows locked, before they are deleted: the files go only when the rows are really gone. */
    void deleteVideosAfterCommit(List<VideoRow> videos) {
        videos.stream().filter(video -> !video.handedOver())
                .forEach(video -> deleteAfterCommit(video.storageKey(), false));
    }

    /** The same for photos. */
    void deleteAfterCommit(List<ImageRow> images) {
        // A handed over AI photo is the same file as the store's product photo; an own one was copied.
        images.stream().filter(image -> !image.aiGenerated() || !image.handedOver())
                .forEach(image -> deleteAfterCommit(image.storageKey(), !image.aiGenerated() && !image.handedOver()));
        // The mask is this page's own file; the store's product gets another one.
        images.stream().map(ImageRow::skinMaskKey).filter(Objects::nonNull)
                .forEach(key -> deleteAfterCommit(key, false));
    }

    private void deleteAfterCommit(String key, boolean privateToo) {
        deletions.removed(key, privateToo);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                deletions.delete(key);
            }
        });
    }

    /** In the transaction that saves a published file; 400 when it was given up meanwhile. */
    void saved(String key) {
        if (!deletions.saved(key)) {
            throw invalid("merchant.image_missing", "key");
        }
    }

    /** A published file that was not saved. */
    void discard(String key) {
        deletions.delete(key);
    }

    private static String prefix(long sampleStoreId) {
        return "samples/" + sampleStoreId + "/";
    }

    private static ApiException invalid(String code, String field) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, field);
    }
}
