package az.jeparla.post;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Store post quotas (#349), bound from {@code jeparla.merchant.posts.*}.
 *
 * @param maxPerStore       posts one store may have at a time
 * @param maxVideosPerStore of them with a video. A post video is at most 30 MB, so 10 is at most 300 MB per store;
 *                          the free storage plan (10 GB, shared with product photos and videos) is the reason.
 *                          Raise it only with the storage plan in mind.
 */
@ConfigurationProperties("jeparla.merchant.posts")
public record StorePostProperties(
        @DefaultValue("60") int maxPerStore,
        @DefaultValue("10") int maxVideosPerStore) {

    public StorePostProperties {
        if (maxPerStore < 0 || maxVideosPerStore < 0) {
            throw new IllegalArgumentException("jeparla.merchant.posts.* must not be negative");
        }
        if (maxVideosPerStore > maxPerStore) {
            throw new IllegalArgumentException(
                    "jeparla.merchant.posts.max-videos-per-store must not exceed max-per-store");
        }
    }
}
