package az.jeparla.sample;

import az.jeparla.common.dto.Decimal;
import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.common.storage.ImageUrls;
import az.jeparla.product.dto.ProductVideoDto;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.ProductRow;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.SampleRows.VideoRow;
import az.jeparla.sample.dto.AdminSampleStoreDto;
import az.jeparla.sample.dto.SampleInviteDto;
import az.jeparla.sample.dto.SampleStoreDto;
import az.jeparla.store.InstagramHandle;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** Sample rows as responses. A product that is hidden or has no photo is left out. */
@Component
class SampleViews {

    private final SampleStores samples;
    private final ImageUrls urls;

    SampleViews(SampleStores samples, ImageUrls urls) {
        this.samples = samples;
        this.urls = urls;
    }

    SampleStoreDto page(StoreRow row) {
        return page(row, row.data().whatsapp(), false, products(row, p -> true));
    }

    /**
     * What an approved store has not finished of the page it took over (#662): only its products are shown, beside the
     * store's own, so buyers write to the store's own number.
     */
    SampleStoreDto joined(StoreRow row) {
        Set<Long> waiting = Set.copyOf(samples.waitingProducts(row.id()));
        return page(row, samples.storeWhatsapp(row.storeId()), true, products(row, p -> waiting.contains(p.id())));
    }

    private static SampleStoreDto page(StoreRow row, String whatsapp, boolean joined,
            List<SampleStoreDto.Product> products) {
        StoreData d = row.data();
        return new SampleStoreDto(d.slug(), d.name(), d.city(), d.address(), d.instagram(),
                d.instagram() == null ? null : InstagramHandle.url(d.instagram()), whatsapp, d.kind(), LocalizedTextDto.of(d.description()), joined,
                products, d.openingHours());
    }

    private List<SampleStoreDto.Product> products(StoreRow row, Predicate<ProductRow> wanted) {
        Map<Long, List<ImageRow>> images = samples.images(row.id()).stream()
                .collect(Collectors.groupingBy(ImageRow::productId));
        Map<Long, VideoRow> videos = samples.videos(row.id()).stream()
                .collect(Collectors.toMap(VideoRow::productId, Function.identity()));
        return samples.products(row.id()).stream()
                .filter(p -> p.hiddenBy() == null && images.containsKey(p.id())).filter(wanted)
                .map(p -> product(p.categorySlug(), p.data(), images.get(p.id()), videos.get(p.id()))).toList();
    }

    /** What the store will find in its chat: a hidden product comes without its photos, as the take-over hands it. */
    List<SampleInviteDto.Product> invited(StoreRow row) {
        Map<Long, List<ImageRow>> images = samples.images(row.id()).stream()
                .collect(Collectors.groupingBy(ImageRow::productId));
        Set<String> groups = samples.groupCategories();
        return samples.products(row.id()).stream().map(p -> {
            String category = p.categorySlug() == null || groups.contains(p.categorySlug()) ? null : p.categorySlug();
            ProductData d = p.data();
            List<ImageRow> photos = p.hiddenBy() == null ? images.getOrDefault(p.id(), List.of()) : List.of();
            return new SampleInviteDto.Product(d.ref(), LocalizedTextDto.of(d.name()), category, d.metal(),
                    d.material(), d.fineness(), Decimal.of(d.weightGrams()), d.size(), money(d),
                    photos.isEmpty() ? null : image(photos.getFirst()),
                    photos.stream().anyMatch(i -> !i.aiGenerated() && !i.handedOver()));
        }).toList();
    }

    AdminSampleStoreDto admin(StoreRow row) {
        Map<Long, String> photos = samples.images(row.id()).stream()
                .collect(Collectors.toMap(ImageRow::productId, i -> urls.url(i.storageKey()), (first, next) -> first));
        List<AdminSampleStoreDto.Product> products = samples.products(row.id()).stream()
                .map(p -> new AdminSampleStoreDto.Product(p.id(), p.data().ref(), LocalizedTextDto.of(p.data().name()),
                        photos.get(p.id()), p.hiddenBy())).toList();
        return new AdminSampleStoreDto(row.id(), row.status(), row.data().whatsapp(), page(row), products,
                row.linkExpiresAt(), samples.claimOf(row).orElse(null), samples.requests(row.id()));
    }

    private static MoneyDto money(ProductData d) {
        return d.price() == null ? null : new MoneyDto(Decimal.of(d.price()), "AZN");
    }

    private SampleStoreDto.Image image(ImageRow i) {
        return new SampleStoreDto.Image(urls.url(i.storageKey()), i.width(), i.height(),
                i.aiGenerated() && i.skinMaskKey() != null ? urls.url(i.skinMaskKey()) : null);
    }

    private SampleStoreDto.Product product(String category, ProductData d, List<ImageRow> images,
            VideoRow video) {
        return new SampleStoreDto.Product(d.ref(), LocalizedTextDto.of(d.name()), LocalizedTextDto.of(d.description()),
                category, d.metal(), d.material(), d.fineness(), Decimal.of(d.weightGrams()), d.size(),
                money(d), d.postUrl(), d.postDate(),
                images.stream().map(this::image).toList(),
                video == null ? null : new ProductVideoDto(urls.url(video.storageKey()), video.contentType(),
                        video.durationMs(), video.width(), video.height(), video.aiGenerated(), false));
    }
}
