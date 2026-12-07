package az.jeparla.post;

import az.jeparla.common.persistence.TimestampedEntity;
import az.jeparla.store.Store;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** A post on the profile of a store (#349, V72): one to ten photos or one video, with an optional caption. */
@Entity
@Table(name = "store_posts")
public class StorePost extends TimestampedEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "store_id", nullable = false, updatable = false)
    private Store store;

    @Enumerated(EnumType.STRING)
    @Column(name = "media_type", nullable = false, updatable = false)
    private StorePostMediaType mediaType;

    @Column(name = "caption")
    private String caption;

    /** Generated or edited with AI: labelled on the store page (CLAUDE.md, honesty). */
    @Column(name = "ai_generated", nullable = false)
    private boolean aiGenerated;

    @OneToMany(mappedBy = "post", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC")
    private List<StorePostMedia> media = new ArrayList<>();

    protected StorePost() {
    }

    public StorePost(Store store, StorePostMediaType mediaType, String caption, boolean aiGenerated) {
        this.store = store;
        this.mediaType = mediaType;
        this.caption = caption;
        this.aiGenerated = aiGenerated;
    }

    public Store getStore() {
        return store;
    }

    public StorePostMediaType getMediaType() {
        return mediaType;
    }

    public String getCaption() {
        return caption;
    }

    public boolean isAiGenerated() {
        return aiGenerated;
    }

    /** In display order. */
    public List<StorePostMedia> getMedia() {
        return Collections.unmodifiableList(media);
    }

    void addMedia(StorePostMedia item) {
        item.setPost(this);
        media.add(item);
    }

    /** Puts the media in the order of {@code ordered} (the same items). */
    void reorder(List<StorePostMedia> ordered) {
        for (int i = 0; i < ordered.size(); i++) {
            ordered.get(i).setSortOrder(i);
        }
        media.sort((a, b) -> Integer.compare(a.getSortOrder(), b.getSortOrder()));
    }
}
