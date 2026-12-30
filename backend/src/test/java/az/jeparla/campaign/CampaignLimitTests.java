package az.jeparla.campaign;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import az.jeparla.admin.AuditService;
import az.jeparla.campaign.dto.CampaignPreviewDto;
import az.jeparla.campaign.dto.CampaignRequest;
import az.jeparla.common.Currencies;
import az.jeparla.common.error.ApiException;
import az.jeparla.product.CatalogLocks;
import az.jeparla.product.Product;
import az.jeparla.product.ProductAccess;
import az.jeparla.product.ProductVariant;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

/** The size limit of a campaign preview, without a database; the rate limits are in {@link CampaignApiTests}. */
class CampaignLimitTests {

    private static final long SELLER = 42L;
    private static final Instant NOW = Instant.parse("2026-12-20T08:00:00Z");
    private static final LocalDate TODAY = LocalDate.parse("2026-12-20");

    private final StoreRepository stores = mock(StoreRepository.class);
    private final ProductAccess products = mock(ProductAccess.class);
    private final CampaignPrices prices = mock(CampaignPrices.class);
    private final MerchantCampaignService service = new MerchantCampaignService(mock(CampaignRepository.class),
            mock(CampaignRefresher.class), prices, stores, products, mock(CatalogLocks.class),
            mock(AuditService.class), mock(HolidayNotices.class), Clock.fixed(NOW, ZoneOffset.UTC));

    @BeforeEach
    void signIn() {
        SecurityContextHolder.getContext().setAuthentication(
                new TestingAuthenticationToken(String.valueOf(SELLER), null, "ROLE_MERCHANT"));
        Store store = mock(Store.class);
        when(store.getStatus()).thenReturn(StoreStatus.APPROVED);
        when(stores.findByOwnerId(SELLER)).thenReturn(Optional.of(store));
        when(prices.day(NOW)).thenReturn(TODAY);
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    private CampaignPreviewDto preview(int productCount, int variantsEach, int days) {
        List<Long> ids = LongStream.rangeClosed(1, productCount).boxed().toList();
        for (Long id : ids) {
            List<ProductVariant> variants = IntStream.range(0, variantsEach)
                    .mapToObj(n -> new VariantWithId("SKU-" + id + "-" + n)).map(ProductVariant.class::cast).toList();
            Product product = mock(Product.class);
            when(product.getId()).thenReturn(id);
            when(product.getVariants()).thenReturn(variants);
            when(products.requireOwner(id)).thenReturn(product);
        }
        return service.preview(new CampaignRequest("Hər gün", CampaignKind.DAILY_DECREASE, DiscountType.AMOUNT,
                new BigDecimal("1.00"), FloorType.FIXED, new BigDecimal("10.00"), TODAY, TODAY.plusDays(days - 1),
                ids));
    }

    /** A FIXED variant as loaded from the database. */
    private static final class VariantWithId extends ProductVariant {

        VariantWithId(String sku) {
            super(sku, null, null, new BigDecimal("850.00"), Currencies.AZN, NOW);
        }

        @Override
        public Long getId() {
            return 1L;
        }
    }

    @Test
    void theLongestCampaignOfAHundredSingleVariantProductsHasAPreview() {
        CampaignPreviewDto preview = preview(100, 1, 90);

        assertThat(preview.variants()).hasSize(100).allSatisfy(variant -> assertThat(variant.days()).hasSize(90));
    }

    @Test
    void aPreviewThatWouldFillTheMemoryIsRefused() {
        assertThatThrownBy(() -> preview(100, 10, 90)).isInstanceOfSatisfying(ApiException.class, e -> {
            assertThat(e.status().value()).isEqualTo(400);
            assertThat(e.code()).isEqualTo("merchant.campaign_preview_size");
            assertThat(e.args()).as("limit, sizes, days, sizes that fit").containsExactly(10_000, 1000L, 90L, 111L);
        });
    }

    /** #386: the seller's page asks for a large campaign in parts; a product with all its sizes fits into one. */
    @Test
    void aProductWithTheMostSizesFitsIntoOnePart() {
        assertThat(preview(11, 10, 90).variants()).hasSize(110);
        assertThat(preview(22, 5, 90).variants()).hasSize(110);
    }

    @Test
    void aStartTooFarAwaySaysSo() {
        assertThatThrownBy(() -> service.preview(new CampaignRequest("Uzaq", CampaignKind.SPECIAL, DiscountType.AMOUNT,
                new BigDecimal("1.00"), FloorType.FIXED, new BigDecimal("10.00"), TODAY.plusDays(366),
                TODAY.plusDays(370), List.of(1L)))).isInstanceOfSatisfying(ApiException.class, e -> {
                    assertThat(e.code()).isEqualTo("merchant.campaign_start_late");
                    assertThat(e.field()).isEqualTo("startsOn");
                });
    }
}
