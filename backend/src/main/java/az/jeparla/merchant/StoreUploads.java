package az.jeparla.merchant;

import az.jeparla.merchant.dto.DraftDtos.DraftDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.product.ProductRepository;
import java.time.Instant;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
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

    /**
     * Single photos of the store uploaded after {@code after} (null: all), the longest waiting first: the time of the
     * last one is until when an admin has seen everything (#426). Photos of that same moment are all there, so a few
     * more than {@value #MAX_PHOTOS} are possible.
     */
    public List<DraftDto> photos(long storeId, Instant after) {
        List<ProductDraft> waiting = drafts.findByStoreIdOrderByCreatedAtAscIdAsc(storeId).stream()
                .filter(draft -> draft.getImageKey() != null)
                .filter(draft -> after == null || draft.getCreatedAt().isAfter(after)).toList();
        int shown = Math.min(MAX_PHOTOS, waiting.size());
        while (shown > 0 && shown < waiting.size()
                && waiting.get(shown).getCreatedAt().equals(waiting.get(shown - 1).getCreatedAt())) {
            shown++;
        }
        return waiting.subList(0, shown).stream().map(draftViews::draft).toList();
    }

    /** 15-minute links of these drafts, by id; an id that is not a photo of this store is left out. */
    public Map<Long, String> photoUrls(long storeId, Collection<Long> draftIds) {
        if (draftIds.isEmpty()) {
            return Map.of();
        }
        Set<Long> wanted = Set.copyOf(draftIds);
        return drafts.findByStoreIdOrderByCreatedAtAscIdAsc(storeId).stream()
                .filter(draft -> draft.getImageKey() != null && wanted.contains(draft.getId()))
                .collect(Collectors.toMap(ProductDraft::getId, draft -> draftViews.draft(draft).imageUrl()));
    }
}
