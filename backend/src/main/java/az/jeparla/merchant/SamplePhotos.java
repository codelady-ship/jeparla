package az.jeparla.merchant;

import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.common.storage.ObjectStorage.StoredObject;
import az.jeparla.product.Product;
import az.jeparla.product.ProductImage;
import az.jeparla.product.ProductRepository;
import az.jeparla.product.ProductVideo;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.VideoRow;
import az.jeparla.sample.SampleStores;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The photos and the clip Jeparla prepared with AI for a sample product (#646) join the product the store makes of it,
 * once that has a photo of the store's own: first the prepared photos in the order of the page, then the store's, and
 * the clip. They stay marked as AI in the database. The files are shared with the sample page, never copied, so the
 * product must not delete them.
 */
@Component
class SamplePhotos {

    private static final String PREFIX = "samples/";

    private final SampleStores samples;
    private final ProductRepository products;
    private final ObjectStorage storage;
    private final MerchantVideoProperties videos;

    SamplePhotos(SampleStores samples, ProductRepository products, ObjectStorage storage,
            MerchantVideoProperties videos) {
        this.samples = samples;
        this.products = products;
        this.storage = storage;
        this.videos = videos;
    }

    /** Whether the file belongs to a sample page. */
    static boolean isShared(String key) {
        return key.startsWith(PREFIX);
    }

    /** The store makes {@code productId} of its draft; nothing happens for a draft that is not of a sample page. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void madeFrom(long draftId, long productId) {
        samples.setProduct(draftId, productId);
    }

    /** Call with the store locked, after the store's own photo was added. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void addTo(Product product) {
        List<ProductImage> prepared = new ArrayList<>();
        int room = MerchantImageService.MAX_IMAGES - product.getImages().size();
        for (ImageRow row : samples.imagesFor(product.getId())) {
            StoredObject file = prepared.size() < room ? storage.headPublic(row.storageKey()).orElse(null) : null;
            if (file != null) {
                prepared.add(new ProductImage(row.storageKey(), row.width(), row.height(), row.contentType(),
                        file.sizeBytes(), true, prepared.size()));
                samples.markHandedOver(row.id());
            }
        }
        if (!prepared.isEmpty()) {
            product.getImages().forEach(image -> image.setSortOrder(image.getSortOrder() + prepared.size()));
            prepared.forEach(product::addImage);
        }
        if (product.getVideo().isEmpty()) {
            samples.videoFor(product.getId()).ifPresent(row -> addVideo(product, row));
        }
    }

    private void addVideo(Product product, VideoRow row) {
        if (products.countVideosOfStore(product.getStore().getId(), product.getId()) >= videos.maxPerStore()) {
            return;
        }
        storage.headPublic(row.storageKey()).ifPresent(file -> {
            product.setVideo(new ProductVideo(row.storageKey(), row.contentType(), file.sizeBytes(), row.durationMs(),
                    row.width(), row.height(), row.aiGenerated()));
            samples.markVideoHandedOver(row.id());
        });
    }
}
