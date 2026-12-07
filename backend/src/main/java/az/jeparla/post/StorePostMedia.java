package az.jeparla.post;

import az.jeparla.common.persistence.CreatedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * One file of a store post (#349, V72): a photo, or the video with its duration and an optional poster frame. The
 * keys are objects in the public bucket, published only after the check of {@link MerchantPostService}.
 */
@Entity
@Table(name = "store_post_media")
public class StorePostMedia extends CreatedEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "post_id", nullable = false, updatable = false)
    private StorePost post;

    @Column(name = "storage_key", nullable = false, unique = true, updatable = false)
    private String storageKey;

    @Column(name = "content_type", nullable = false, updatable = false)
    private String contentType;

    @Column(name = "size_bytes", nullable = false, updatable = false)
    private long sizeBytes;

    @Column(name = "width", nullable = false, updatable = false)
    private int width;

    @Column(name = "height", nullable = false, updatable = false)
    private int height;

    /** Only a video has one. */
    @Column(name = "duration_ms", updatable = false)
    private Integer durationMs;

    /** Only a video may have one: a frame the browser captured, published as a photo. */
    @Column(name = "poster_key", unique = true, updatable = false)
    private String posterKey;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    protected StorePostMedia() {
    }

    StorePostMedia(String storageKey, String contentType, long sizeBytes, int width, int height, Integer durationMs,
            String posterKey, int sortOrder) {
        this.storageKey = storageKey;
        this.contentType = contentType;
        this.sizeBytes = sizeBytes;
        this.width = width;
        this.height = height;
        this.durationMs = durationMs;
        this.posterKey = posterKey;
        this.sortOrder = sortOrder;
    }

    public StorePost getPost() {
        return post;
    }

    void setPost(StorePost post) {
        this.post = post;
    }

    public String getStorageKey() {
        return storageKey;
    }

    public String getContentType() {
        return contentType;
    }

    public long getSizeBytes() {
        return sizeBytes;
    }

    public int getWidth() {
        return width;
    }

    public int getHeight() {
        return height;
    }

    public Integer getDurationMs() {
        return durationMs;
    }

    public String getPosterKey() {
        return posterKey;
    }

    public int getSortOrder() {
        return sortOrder;
    }

    void setSortOrder(int sortOrder) {
        this.sortOrder = sortOrder;
    }
}
