package az.jeparla.post;

import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Store posts (#349). The media of a page are loaded in one batch ({@code default_batch_fetch_size}). */
public interface StorePostRepository extends JpaRepository<StorePost, Long> {

    /** Posts of a store, newest first ({@code store_posts_store_created_idx}). */
    @Query("select p from StorePost p where p.store.id = :storeId order by p.createdAt desc, p.id desc")
    Page<StorePost> findPageOfStore(@Param("storeId") long storeId, Pageable page);

    @Query("select p from StorePost p where p.store.id = :storeId order by p.createdAt desc, p.id desc")
    List<StorePost> findAllOfStore(@Param("storeId") long storeId);

    @Query("select count(p) from StorePost p where p.store.id = :storeId")
    long countOfStore(@Param("storeId") long storeId);

    @Query("select count(p) from StorePost p where p.store.id = :storeId and p.mediaType = :type")
    long countOfStore(@Param("storeId") long storeId, @Param("type") StorePostMediaType type);

    /** The post a published file belongs to (a double submit finds the post it already is). */
    @Query("select m.post from StorePostMedia m where m.storageKey = :key")
    Optional<StorePost> findByMediaKey(@Param("key") String key);
}
