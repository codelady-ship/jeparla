package az.jeparla.campaign;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.campaign.dto.CampaignDto;
import az.jeparla.campaign.dto.CampaignPreviewDto;
import az.jeparla.campaign.dto.CampaignRequest;
import az.jeparla.campaign.dto.HolidayDto;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.product.CatalogLocks;
import az.jeparla.product.Fineness;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.Metal;
import az.jeparla.product.Product;
import az.jeparla.product.ProductAccess;
import az.jeparla.product.ProductVariant;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.data.domain.Limit;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Campaigns of the seller's own store (#360). The store comes from the token, every product through
 * {@link ProductAccess#requireOwner} (403 another seller's, 404 missing), a campaign by its store's owner. A BLOCKED
 * store is read-only. Changes of one store take turns (its row is locked), so two campaigns never get the same
 * product on the same day.
 */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantCampaignService {

    static final int MAX_DAYS = 90;
    static final int MAX_DAYS_AHEAD = 365;
    static final int MAX_OPEN = 50;
    static final int MAX_LISTED = 200;
    /** Prices (variants x days) of one preview: the whole answer is in memory until the client has read it. */
    static final int MAX_PREVIEW_PRICES = 10_000;
    private static final BigDecimal MAX_PERCENT = BigDecimal.valueOf(90);
    /** No campaign has this id. */
    private static final long NEW = 0;

    private final CampaignRepository campaigns;
    private final CampaignRefresher refresher;
    private final CampaignPrices prices;
    private final StoreRepository stores;
    private final ProductAccess products;
    private final CatalogLocks locks;
    private final AuditService audit;
    private final HolidayNotices holidays;
    private final Clock clock;

    public MerchantCampaignService(CampaignRepository campaigns, CampaignRefresher refresher, CampaignPrices prices,
            StoreRepository stores, ProductAccess products, CatalogLocks locks, AuditService audit,
            HolidayNotices holidays, Clock clock) {
        this.campaigns = campaigns;
        this.refresher = refresher;
        this.prices = prices;
        this.stores = stores;
        this.products = products;
        this.locks = locks;
        this.audit = audit;
        this.holidays = holidays;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<CampaignDto> list() {
        LocalDate today = today();
        return campaigns.findForList(ownStore().getId(), today, Limit.of(MAX_LISTED)).stream()
                .map(campaign -> CampaignDto.of(campaign, today)).toList();
    }

    @Transactional(readOnly = true)
    public List<HolidayDto> holidays() {
        return holidays.coming(today());
    }

    @Transactional(readOnly = true)
    public CampaignDto get(long id) {
        return CampaignDto.of(owned(id), today());
    }

    @Transactional(readOnly = true)
    public CampaignPreviewDto preview(CampaignRequest request) {
        requireWritable(ownStore());
        Map<Metal, BigDecimal> gramPrices = new EnumMap<>(Metal.class);
        List<CampaignPreviewDto.Variant> rows = new ArrayList<>();
        List<Product> chosen = check(request);
        long days = ChronoUnit.DAYS.between(request.startsOn(), request.endsOn()) + 1;
        long sizes = chosen.stream().mapToLong(product -> product.getVariants().size()).sum();
        if (sizes * days > MAX_PREVIEW_PRICES) {
            throw invalid("merchant.campaign_preview_size", "productIds").withArgs(MAX_PREVIEW_PRICES, sizes, days,
                    MAX_PREVIEW_PRICES / days);
        }
        for (Product product : chosen) {
            for (ProductVariant variant : product.getVariants()) {
                Fineness fineness = variant.getFineness();
                BigDecimal gram = fineness == null ? null
                        : gramPrices.computeIfAbsent(fineness.getMetal(), metal -> prices.gramPrice(fineness));
                rows.add(row(request.terms(), product, variant, gram));
            }
        }
        return new CampaignPreviewDto(rows);
    }

    private static CampaignPreviewDto.Variant row(CampaignPricing.Terms terms, Product product, ProductVariant variant,
            BigDecimal gramPrice) {
        BigDecimal base = variant.getSellerPrice();
        BigDecimal floor = null;
        List<CampaignPreviewDto.Day> days = new ArrayList<>();
        for (LocalDate day = terms.startsOn(); !day.isAfter(terms.endsOn()); day = day.plusDays(1)) {
            CampaignPricing.Price price = CampaignPrices.price(terms, variant, base, gramPrice, day);
            floor = price.floor();
            days.add(new CampaignPreviewDto.Day(day.toString(), MoneyDto.of(price.amount(), variant.getCurrency()),
                    price.atFloor()));
        }
        return new CampaignPreviewDto.Variant(product.getId(), variant.getId(), variant.getSku(), variant.getSize(),
                MoneyDto.of(base, variant.getCurrency()),
                floor == null ? null : MoneyDto.of(floor, variant.getCurrency()), days);
    }

    @Transactional
    public CampaignDto create(CampaignRequest request) {
        Store store = lockedStore();
        // Before check() loads them: a price change that commits meanwhile must not be overwritten (#379).
        refresher.lockProducts(store.getId(), request.productIds());
        check(request);
        requireRoom(store);
        List<Long> productIds = request.productIds().stream().distinct().toList();
        requireFree(productIds, NEW, request.startsOn(), request.endsOn());
        Campaign campaign = campaigns.saveAndFlush(
                new Campaign(store, request.name().strip(), request.terms(), productIds));
        refresher.refreshProducts(store.getId(), productIds);
        record("CAMPAIGN_CREATED", campaign);
        return CampaignDto.of(campaign, today());
    }

    @Transactional
    public CampaignDto pause(long id) {
        Campaign campaign = ownedOpen(id);
        if (campaign.getPausedAt() == null) {
            campaign.pause(clock.instant());
            refreshAndRecord(campaign, "CAMPAIGN_PAUSED");
        }
        return CampaignDto.of(campaign, today());
    }

    @Transactional
    public CampaignDto resume(long id) {
        Campaign campaign = ownedOpen(id);
        if (campaign.getPausedAt() != null) {
            LocalDate today = today();
            requireRoom(campaign.getStore());
            // Only the days that are left count: another campaign may have had the product in between.
            LocalDate from = campaign.getStartsOn().isBefore(today) ? today : campaign.getStartsOn();
            requireFree(campaign.getProductIds(), id, from, campaign.getEndsOn());
            campaign.resume();
            refreshAndRecord(campaign, "CAMPAIGN_RESUMED");
        }
        return CampaignDto.of(campaign, today());
    }

    // ------------------------------------------------------------------ helpers

    private void refreshAndRecord(Campaign campaign, String action) {
        campaigns.saveAndFlush(campaign);
        refresher.refreshProducts(campaign.getStore().getId(), campaign.getProductIds());
        record(action, campaign);
    }

    private void record(String action, Campaign campaign) {
        Store store = campaign.getStore();
        audit.record(action, AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"campaignId\":" + campaign.getId() + "}");
    }

    /** Checks the request and returns its products, all of them the seller's own. */
    private List<Product> check(CampaignRequest request) {
        LocalDate today = today();
        if (request.startsOn().isAfter(today.plusDays(MAX_DAYS_AHEAD))) {
            throw invalid("merchant.campaign_start_late", "startsOn").withArgs(MAX_DAYS_AHEAD);
        }
        if (request.startsOn().isBefore(today) || request.endsOn().isBefore(request.startsOn())
                || ChronoUnit.DAYS.between(request.startsOn(), request.endsOn()) >= MAX_DAYS) {
            throw invalid("merchant.campaign_dates", "endsOn").withArgs(MAX_DAYS);
        }
        if (request.discountType() == DiscountType.PERCENT && request.discountValue().compareTo(MAX_PERCENT) > 0) {
            throw invalid("merchant.campaign_discount", "discountValue").withArgs(MAX_PERCENT.toPlainString());
        }
        if (request.floorType() == FloorType.FIXED && request.floorValue().signum() == 0) {
            throw invalid("merchant.campaign_floor", "floorValue");
        }
        List<Product> chosen = new ArrayList<>();
        for (Long id : request.productIds().stream().distinct().toList()) {
            Product product = products.requireOwner(id);
            if (product.isDeleted()) {
                throw ApiException.notFound();
            }
            chosen.add(product);
        }
        if (request.floorType() == FloorType.METAL_PERCENT) {
            if (chosen.stream().anyMatch(product -> product.getMaterialKind() == MaterialKind.FASHION)) {
                throw invalid("merchant.campaign_floor_metal", "floorType");
            }
            boolean noQuote = chosen.stream().flatMap(product -> product.getVariants().stream())
                    .map(ProductVariant::getFineness).filter(Objects::nonNull).distinct()
                    .anyMatch(fineness -> prices.gramPrice(fineness) == null);
            if (noQuote) {
                throw new ApiException(HttpStatus.CONFLICT, "merchant.campaign_no_metal_price", "floorType");
            }
        }
        return chosen;
    }

    /** A stopped campaign takes no place (#383); it needs one again to go on. */
    private void requireRoom(Store store) {
        if (campaigns.countByStoreIdAndPausedAtIsNullAndEndsOnGreaterThanEqual(store.getId(), today()) >= MAX_OPEN) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.campaign_limit").withArgs(MAX_OPEN);
        }
    }

    private void requireFree(Collection<Long> productIds, long campaignId, LocalDate from, LocalDate to) {
        if (!campaigns.findTakenProducts(productIds, campaignId, from, to).isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.campaign_overlap", "productIds");
        }
    }

    private Campaign owned(long id) {
        Campaign campaign = campaigns.findById(id).orElseThrow(ApiException::notFound);
        Long userId = CurrentUser.id();
        if (!userId.equals(campaign.getStore().getOwner().getId())) {
            throw new AccessDeniedException("Campaign " + id + " is not owned by user " + userId);
        }
        return campaign;
    }

    /** The seller's campaign for a change, read after the store is locked. */
    private Campaign ownedOpen(long id) {
        lockedStore();
        Campaign campaign = owned(id);
        if (campaign.statusOn(today()) == CampaignStatus.ENDED) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.campaign_ended");
        }
        return campaign;
    }

    private Store ownStore() {
        return stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
    }

    private Store lockedStore() {
        Store store = ownStore();
        locks.lock(store);
        requireWritable(store);
        return store;
    }

    private static void requireWritable(Store store) {
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
    }

    private LocalDate today() {
        return prices.day(clock.instant());
    }

    private static ApiException invalid(String code, String field) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, field);
    }
}
