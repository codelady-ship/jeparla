package az.jeparla.post;

import az.jeparla.common.storage.ImageUrls;
import az.jeparla.post.dto.StorePostDto;
import az.jeparla.post.dto.StorePostMediaDto;
import org.springframework.stereotype.Component;

/** Store posts as the API shows them (#349). */
@Component
class StorePostViews {

    private final ImageUrls urls;

    StorePostViews(ImageUrls urls) {
        this.urls = urls;
    }

    StorePostDto post(StorePost post) {
        return new StorePostDto(post.getId(), post.getMediaType(), post.getCaption(), post.isAiGenerated(),
                post.getCreatedAt().toString(), post.getMedia().stream().map(this::media).toList());
    }

    private StorePostMediaDto media(StorePostMedia media) {
        return new StorePostMediaDto(media.getId(), urls.url(media.getStorageKey()), media.getContentType(),
                media.getWidth(), media.getHeight(), media.getSizeBytes(), media.getDurationMs(),
                urls.url(media.getPosterKey()));
    }
}
