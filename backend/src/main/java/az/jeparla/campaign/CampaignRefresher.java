package az.jeparla.campaign;

import az.jeparla.pricing.MetalPriceProperties;
import az.jeparla.pricing.PriceHistory;
import az.jeparla.pricing.PriceHistoryRepository;
import az.jeparla.product.Fineness;
import az.jeparla.product.Metal;
import az.jeparla.product.ProductVariant;
import az.jeparla.product.ProductVariantRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Brings variants to the campaign price of today (#360): starts, moves and ends campaigns. Idempotent: an unchanged
 * price writes nothing; a changed one writes a {@code price_history} row with the reason CAMPAIGN. The variants are
 * locked while they change. A failed batch is retried one by one, so one bad row never blocks the others.
 */
@Service
public class CampaignRefresher {

    private static final Logger log = LoggerFactory.getLogger(CampaignRefresher.class);

    /** Variant counts of one run. */
    public record Result(int changed, int unchanged, int failed) {

        static final Result EMPTY = new Result(0, 0, 0);

        Result plus(Result other) {
            return new Result(changed + other.changed, unchanged + other.unchanged, failed + other.failed);
        }
    }

    private final CampaignRepository campaigns;
    private final CampaignPrices prices;
    private final ProductVariantRepository variants;
    private final PriceHistoryRepository history;
    private final TransactionTemplate transactions;
    private final MetalPriceProperties properties;
    private final Clock clock;

    public CampaignRefresher(CampaignRepository campaigns, CampaignPrices prices, ProductVariantRepository variants,
            PriceHistoryRepository history, PlatformTransactionManager transactionManager,
            MetalPriceProperties properties, Clock clock) {
        this.campaigns = campaigns;
        this.prices = prices;
        this.variants = variants;
        this.history = history;
        this.transactions = new TransactionTemplate(transactionManager);
        this.properties = properties;
        this.clock = clock;
    }

    /** Every variant with a campaign, in batches of their own transactions. */
    public Result refreshAll() {
        List<Long> ids = campaigns.findVariantIdsToRefresh(prices.day(clock.instant()));
        Result result = Result.EMPTY;
        for (int from = 0; from < ids.size(); from += properties.batchSize()) {
            List<Long> batch = ids.subList(from, Math.min(from + properties.batchSize(), ids.size()));
            result = result.plus(refreshBatch(batch));
        }
        return result;
    }

    private Result refreshBatch(List<Long> ids) {
        try {
            return Objects.requireNonNull(
                    transactions.execute(status -> refresh(variants.findLiveByIdInForUpdate(ids))));
        } catch (RuntimeException e) {
            if (ids.size() == 1) {
                log.error("Campaign price of variant {} failed; it keeps its last price", ids.getFirst(), e);
                return new Result(0, 0, 1);
            }
            log.warn("Campaign batch of {} variants failed ({}); retrying one by one", ids.size(), e.toString());
            return ids.stream().map(id -> refreshBatch(List.of(id))).reduce(Result.EMPTY, Result::plus);
        }
    }

    /**
     * Locks the variants of the store's products until the caller's transaction ends. Call it before anything loads
     * them, so what is read afterwards is what the last price change left (#379).
     */
    public void lockProducts(Long storeId, Collection<Long> productIds) {
        variants.findLiveByProductIdInForUpdate(storeId, productIds);
    }

    /** The variants of the store's products, in the caller's transaction; see {@link #lockProducts}. */
    public Result refreshProducts(Long storeId, Collection<Long> productIds) {
        return refresh(variants.findLiveByProductIdInForUpdate(storeId, productIds));
    }

    private Result refresh(List<ProductVariant> locked) {
        Instant now = clock.instant();
        // One query for the campaigns and one per metal, however many variants there are (#382).
        Map<Long, Campaign> running = prices.running(
                locked.stream().map(variant -> variant.getProduct().getId()).collect(Collectors.toSet()), now);
        Map<Metal, Optional<BigDecimal>> gramPrices = new EnumMap<>(Metal.class);
        int changed = 0;
        for (ProductVariant variant : locked) {
            Campaign before = variant.getCampaign();
            BigDecimal previous = variant.getPrice();
            Optional<Campaign> campaign = Optional.ofNullable(running.get(variant.getProduct().getId()));
            Fineness fineness = variant.getFineness();
            BigDecimal gramPrice = campaign.isEmpty() || fineness == null ? null
                    : gramPrices.computeIfAbsent(fineness.getMetal(),
                            metal -> Optional.ofNullable(prices.gramPrice(fineness))).orElse(null);
            prices.apply(variant, campaign, gramPrice, now);
            if (previous.compareTo(variant.getPrice()) != 0) {
                history.save(PriceHistory.ofCampaign(variant, previous, campaign.orElse(before)));
                changed++;
            }
        }
        return new Result(changed, locked.size() - changed, 0);
    }
}
