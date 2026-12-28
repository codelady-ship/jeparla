package az.jeparla.sample;

import az.jeparla.common.error.ApiException;
import az.jeparla.common.storage.ImageProbe;
import az.jeparla.common.storage.ImageProbe.ImageInfo;
import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.common.storage.ObjectStorage.PresignedUpload;
import az.jeparla.common.storage.ObjectStorage.StoredObject;
import az.jeparla.common.storage.StagedUploadChangedException;
import az.jeparla.merchant.MerchantImageService;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.sample.SampleRows.ImageRow;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Photo files of the sample pages: the same presigned upload and the same check of the stored file as product photos.
 * An original is kept in the private bucket too, under the same key: it becomes a photo draft when the store joins.
 */
@Component
class SampleFiles {

    private static final Logger log = LoggerFactory.getLogger(SampleFiles.class);

    private final ObjectStorage storage;

    SampleFiles(ObjectStorage storage) {
        this.storage = storage;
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

    /** Checks the uploaded file and publishes it; whatever is refused is deleted. */
    ImageInfo publish(long sampleStoreId, String key, String sha256, boolean keepPrivate) {
        if (!Pattern.matches(Pattern.quote(prefix(sampleStoreId)) + "[0-9a-f-]{36}\\.(jpg|png|webp)", key)) {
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

    /** The files go only when the rows are really gone. */
    void deleteAfterCommit(List<ImageRow> images) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                images.forEach(image -> delete(image.storageKey(), !image.aiGenerated() && !image.handedOver()));
            }
        });
    }

    /** Best effort: nothing points at the file any more. */
    void delete(String key, boolean privateToo) {
        try {
            storage.delete(key);
            if (privateToo) {
                storage.deletePrivate(key);
            }
        } catch (RuntimeException e) {
            log.warn("Could not delete the sample photo {}: {}", key, e.toString());
        }
    }

    private static String prefix(long sampleStoreId) {
        return "samples/" + sampleStoreId + "/";
    }

    private static ApiException invalid(String code, String field) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, field);
    }
}
