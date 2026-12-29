package az.jeparla.campaign;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

import az.jeparla.pricing.MetalPriceProperties;
import az.jeparla.pricing.MetalPriceSnapshotRepository;
import az.jeparla.pricing.PriceHistoryRepository;
import az.jeparla.pricing.QuoteStatus;
import az.jeparla.product.Fineness;
import az.jeparla.product.Metal;
import az.jeparla.product.Product;
import az.jeparla.product.ProductVariant;
import az.jeparla.product.ProductVariantRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;

/** #382: a batch reads the campaigns once and each metal once, however many variants it has. */
class CampaignRefresherTests {

    private static final BigDecimal PRICE = new BigDecimal("500.00");

    private final CampaignRepository campaigns = mock(CampaignRepository.class);
    private final MetalPriceSnapshotRepository snapshots = mock(MetalPriceSnapshotRepository.class);
    private final ProductVariantRepository variants = mock(ProductVariantRepository.class);
    private final MetalPriceProperties properties = mock(MetalPriceProperties.class);

    private CampaignRefresher refresher() {
        when(properties.zone()).thenReturn(ZoneId.of("Asia/Baku"));
        return new CampaignRefresher(campaigns, new CampaignPrices(campaigns, snapshots, properties), variants,
                mock(PriceHistoryRepository.class), mock(PlatformTransactionManager.class), properties,
                Clock.fixed(Instant.parse("2026-11-06T08:00:00Z"), ZoneOffset.UTC));
    }

    private static ProductVariant variant(long productId, Metal metal) {
        Product product = mock(Product.class);
        when(product.getId()).thenReturn(productId);
        Fineness fineness = mock(Fineness.class);
        when(fineness.getMetal()).thenReturn(metal);
        ProductVariant variant = mock(ProductVariant.class);
        when(variant.getProduct()).thenReturn(product);
        when(variant.getFineness()).thenReturn(fineness);
        when(variant.getPrice()).thenReturn(PRICE);
        when(variant.getSellerPrice()).thenReturn(PRICE);
        return variant;
    }

    @Test
    void aBatchOfTwoHundredVariantsAsksOnceForTheCampaignsAndOncePerMetal() {
        Campaign campaign = mock(Campaign.class);
        when(campaign.statusOn(any())).thenReturn(CampaignStatus.PAUSED);
        List<ProductVariant> batch = new ArrayList<>();
        List<Object[]> rows = new ArrayList<>();
        for (long product = 1; product <= 20; product++) {
            for (int size = 0; size < 10; size++) {
                batch.add(variant(product, product % 2 == 0 ? Metal.GOLD : Metal.SILVER));
            }
            rows.add(new Object[] {product, campaign});
        }
        when(variants.findLiveByProductIdInForUpdate(any(), anyCollection())).thenReturn(batch);
        when(campaigns.findRunning(anyCollection(), any())).thenReturn(rows);
        when(snapshots.findFirstByMetalAndStatusOrderByQuoteDateDescIdDesc(any(), any())).thenReturn(Optional.empty());

        CampaignRefresher.Result result = refresher().refreshProducts(1L, List.of(1L));

        assertThat(result.unchanged()).isEqualTo(200);
        verify(campaigns, times(1)).findRunning(anyCollection(), any(LocalDate.class));
        // No quote yet is remembered too.
        for (Metal metal : List.of(Metal.GOLD, Metal.SILVER)) {
            verify(snapshots, times(1)).findFirstByMetalAndStatusOrderByQuoteDateDescIdDesc(metal, QuoteStatus.APPLIED);
        }
        verifyNoMoreInteractions(campaigns, snapshots);
    }
}
