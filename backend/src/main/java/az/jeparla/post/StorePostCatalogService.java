package az.jeparla.post;

import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.post.dto.StorePostDto;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public reads of store posts (#349): only posts of an APPROVED store, newest first. */
@Service
@Transactional(readOnly = true)
public class StorePostCatalogService {

    public static final int DEFAULT_SIZE = 12;
    public static final int MAX_SIZE = 48;

    private final StoreRepository stores;
    private final StorePostRepository posts;
    private final StorePostViews views;

    public StorePostCatalogService(StoreRepository stores, StorePostRepository posts, StorePostViews views) {
        this.stores = stores;
        this.posts = posts;
        this.views = views;
    }

    /** {@code GET /stores/{slug}/posts}: 404 unless the store is APPROVED. */
    public PageDto<StorePostDto> posts(String slug, int page, int size) {
        Store store = stores.findPublicBySlug(slug).orElseThrow(ApiException::notFound);
        return PageDto.of(posts.findPageOfStore(store.getId(), PageRequest.of(page, size)), views::post);
    }
}
