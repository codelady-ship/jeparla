package az.jeparla.merchant;

import az.jeparla.common.persistence.LongIdEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;

/**
 * One presigned photo upload the API handed out (#154, V14). Open while it is neither attached nor
 * discarded; it counts toward the photo limit of its product until it expires, and toward the daily limit
 * of its store for 24 hours.
 */
@Entity
@Table(name = "image_upload_slots")
public class ImageUploadSlot extends LongIdEntity {

    @Column(name = "storage_key", nullable = false, unique = true, updatable = false)
    private String storageKey;

    /** NULL for an upload of a store post (#349, V72): it belongs to the store only. */
    @Column(name = "product_id", updatable = false)
    private Long productId;

    @Column(name = "store_id", nullable = false, updatable = false)
    private Long storeId;

    /** Gallery photo or evidence photo kind (V21); the attach checks it. */
    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, updatable = false)
    private ImageUploadKind kind = ImageUploadKind.GALLERY;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false, updatable = false)
    private Instant expiresAt;

    @Column(name = "attached_at")
    private Instant attachedAt;

    @Column(name = "discarded_at")
    private Instant discardedAt;

    protected ImageUploadSlot() {
    }

    ImageUploadSlot(String storageKey, long productId, long storeId, Instant createdAt, Instant expiresAt) {
        this.storageKey = storageKey;
        this.productId = productId;
        this.storeId = storeId;
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }

    ImageUploadSlot(String storageKey, long productId, long storeId, ImageUploadKind kind, Instant createdAt,
            Instant expiresAt) {
        this(storageKey, productId, storeId, createdAt, expiresAt);
        this.kind = kind;
    }

    private ImageUploadSlot(String storageKey, long storeId, ImageUploadKind kind, Instant createdAt,
            Instant expiresAt) {
        this.storageKey = storageKey;
        this.storeId = storeId;
        this.kind = kind;
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }

    /** An upload of a store post (#349): {@code kind} is {@link ImageUploadKind#POST_PHOTO} or {@code POST_VIDEO}. */
    public static ImageUploadSlot forStorePost(String storageKey, long storeId, ImageUploadKind kind,
            Instant createdAt, Instant expiresAt) {
        if (!kind.isPost()) {
            throw new IllegalArgumentException("Not a post upload kind: " + kind);
        }
        return new ImageUploadSlot(storageKey, storeId, kind, createdAt, expiresAt);
    }

    public ImageUploadKind getKind() {
        return kind;
    }

    public String getStorageKey() {
        return storageKey;
    }

    /** The product of the upload; 0 (no product has it) for an upload of a store post. */
    long getProductId() {
        return productId == null ? 0L : productId;
    }

    public long getStoreId() {
        return storeId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public boolean isOpen() {
        return attachedAt == null && discardedAt == null;
    }

    public void attached(Instant now) {
        this.attachedAt = now;
    }

    /** The uploaded file was refused and deleted (#398): the place of the upload is free again. */
    void discarded(Instant now) {
        this.discardedAt = now;
    }
}
