package az.jeparla.campaign;

import az.jeparla.common.Currencies;
import az.jeparla.pricing.MetalPriceProperties;
import az.jeparla.pricing.MetalPriceSnapshot;
import az.jeparla.pricing.MetalPriceSnapshotRepository;
import az.jeparla.pricing.QuoteStatus;
import az.jeparla.product.Fineness;
import az.jeparla.product.ProductVariant;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import org.springframework.stereotype.Component;

/**
 * The campaign price of a variant (#360): {@link CampaignPricing} with the variant's data and the metal quote in use.
 * Whoever sets the seller's price of a variant (the seller's edit, the repricing job, the campaign job) uses this, so
 * they all agree. Call inside a transaction; writing the price history is up to the caller.
 */
@Component
public class CampaignPrices {

    private final CampaignRepository campaigns;
    private final MetalPriceSnapshotRepository snapshots;
    private final MetalPriceProperties properties;

    public CampaignPrices(CampaignRepository campaigns, MetalPriceSnapshotRepository snapshots,
            MetalPriceProperties properties) {
        this.campaigns = campaigns;
        this.snapshots = snapshots;
        this.properties = properties;
    }

    /** The business day (Asia/Baku) campaigns count in. */
    public LocalDate day(Instant now) {
        return LocalDate.ofInstant(now, properties.zone());
    }

    /** The campaign that applies to the product now. */
    public Optional<Campaign> running(Long productId, Instant now) {
        return campaigns.findRunning(productId, day(now)).stream().findFirst();
    }

    /** Puts the running campaign on the variant's current seller price, or takes a finished one off. */
    public void apply(ProductVariant variant, Optional<Campaign> running, Instant now) {
        if (running.isEmpty()) {
            variant.endCampaign(now);
            return;
        }
        Campaign campaign = running.get();
        BigDecimal price = price(campaign, variant, variant.getSellerPrice(), gramPrice(variant.getFineness()), now);
        variant.applyCampaignPrice(campaign, price, now);
    }

    /** The price under {@code campaign} for a seller price of {@code base}; {@code base} when it does not apply now. */
    public BigDecimal price(Campaign campaign, ProductVariant variant, BigDecimal base, BigDecimal gramPrice,
            Instant now) {
        LocalDate day = day(now);
        if (campaign.statusOn(day) != CampaignStatus.RUNNING) {
            return base;
        }
        return price(campaign.terms(), variant, base, gramPrice, day).amount();
    }

    /** The price of {@code variant} on {@code day} under these terms, with the metal price given. */
    static CampaignPricing.Price price(CampaignPricing.Terms terms, ProductVariant variant, BigDecimal base,
            BigDecimal gramPrice, LocalDate day) {
        if (!Currencies.AZN.equals(variant.getCurrency())) {
            return new CampaignPricing.Price(base, null, false);
        }
        BigDecimal metal = variant.getFineness() == null ? null
                : CampaignPricing.metalValue(variant.getWeightGrams(), variant.getFineness().getValue(), gramPrice);
        return CampaignPricing.price(terms, base, metal, variant.getMinPrice(), day);
    }

    /** AZN per gram of the pure metal in use; null without a metal or a quote. */
    public BigDecimal gramPrice(Fineness fineness) {
        if (fineness == null) {
            return null;
        }
        return snapshots.findFirstByMetalAndStatusOrderByQuoteDateDescIdDesc(fineness.getMetal(), QuoteStatus.APPLIED)
                .filter(quote -> Currencies.AZN.equals(quote.getCurrency()))
                .map(MetalPriceSnapshot::getPricePerGram).orElse(null);
    }
}
