package az.jeparla.merchant;

import az.jeparla.merchant.dto.DraftDtos.DraftDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.product.ProductRepository;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Component;

/**
 * What a seller uploaded, as the seller sees it, for the admin who prepares the catalog. ADMIN only: the single
 * photos are private files. Call inside a transaction.
 */
@Component
@PreAuthorize("hasRole('ADMIN')")
public class StoreUploads {

    private static final int MAX_PHOTOS = 300;

    private final ProductRepository products;
    private final ProductDraftRepository drafts;
    private final MerchantViews views;
    private final DraftViews draftViews;

    public StoreUploads(ProductRepository products, ProductDraftRepository drafts, MerchantViews views,
            DraftViews draftViews) {
        this.products = products;
        this.drafts = drafts;
        this.views = views;
        this.draftViews = draftViews;
    }

    /** The products with these ids, in this order. */
    public List<MerchantProductDto> products(List<Long> ids) {
        return products.findByIdIn(ids).stream().sorted(Comparator.comparingInt(p -> ids.indexOf(p.getId())))
                .map(views::product).toList();
    }

    /** Single photos of the store uploaded after {@code after} (null: all), newest first. */
    public List<DraftDto> photos(long storeId, Instant after) {
        return drafts.findByStoreIdOrderByCreatedAtDescIdDesc(storeId).stream()
                .filter(draft -> after == null || draft.getCreatedAt().isAfter(after))
                .limit(MAX_PHOTOS).map(draftViews::draft).toList();
    }
}
