package az.jeparla.merchant;

import az.jeparla.common.Currencies;
import az.jeparla.common.dto.Decimal;
import az.jeparla.common.dto.MoneyDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.merchant.dto.BulkStatusResultDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.merchant.dto.MerchantVariantDto;
import az.jeparla.merchant.dto.PriceRuleRequest;
import az.jeparla.merchant.dto.PricingExampleDto;
import az.jeparla.merchant.dto.PricingPreviewDto;
import az.jeparla.merchant.dto.PricingRuleRequest;
import az.jeparla.merchant.dto.VariantRequest;
import az.jeparla.pricing.MetalPriceSnapshot;
import az.jeparla.pricing.MetalPriceSnapshotRepository;
import az.jeparla.pricing.PricingEngine;
import az.jeparla.pricing.PricingEngine.Breakdown;
import az.jeparla.pricing.PricingEngine.Rule;
import az.jeparla.pricing.QuoteStatus;
import az.jeparla.product.MaterialKind;
import az.jeparla.product.Metal;
import az.jeparla.product.PricingMode;
import az.jeparla.product.ProductStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The store's percentage over the metal price and its lowest and highest price, for many products at once (#360). The
 * rule is the one of the product form ({@link PricingEngine}); this class only sets it on several products, each in its
 * own transaction through {@link MerchantProductService#updateVariant} (the same checks, ownership, locks and audit).
 *
 * <p>The limits are given in percent of the price the new rule gives today, because one amount in AZN cannot fit many
 * products; they are stored as AZN per variant. A FIXED price is only linked to the metal when the seller asks for it:
 * labour and stones are not known then, so the preview shows the new price first. FASHION products have no metal value
 * and keep their fixed price.
 */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantPricingService {

    /** The example of the explanation: a ring of 3 g in gold 585. */
    static final Metal EXAMPLE_METAL = Metal.GOLD;
    static final int EXAMPLE_FINENESS = 585;
    static final BigDecimal EXAMPLE_WEIGHT = new BigDecimal("3.000");

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final MerchantProductService products;
    private final MetalPriceSnapshotRepository snapshots;
    private final MessageSource messages;
    private final TransactionTemplate eachProduct;

    public MerchantPricingService(MerchantProductService products, MetalPriceSnapshotRepository snapshots,
            MessageSource messages, PlatformTransactionManager transactions) {
        this.products = products;
        this.snapshots = snapshots;
        this.messages = messages;
        this.eachProduct = new TransactionTemplate(transactions);
        this.eachProduct.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** How the percentage works, with today's metal price. */
    public PricingExampleDto example(BigDecimal markupPercent) {
        MetalPriceSnapshot quote = quote(EXAMPLE_METAL);
        Breakdown parts = PricingEngine.breakdown(EXAMPLE_WEIGHT, EXAMPLE_FINENESS, quote.getPricePerGram(),
                new Rule(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, markupPercent, null, null));
        return new PricingExampleDto(EXAMPLE_METAL, EXAMPLE_FINENESS, Decimal.of(EXAMPLE_WEIGHT),
                azn(quote.getPricePerGram()), quote.getQuoteDate().toString(), Decimal.of(markupPercent),
                azn(parts.metal()), azn(parts.markup()), azn(parts.total()));
    }

    /** What {@link #apply} would do, per product; saves nothing. */
    public PricingPreviewDto preview(PriceRuleRequest request) {
        requireChange(request);
        List<PricingPreviewDto.Product> rows = new ArrayList<>();
        for (Long id : request.ids().stream().distinct().toList()) {
            try {
                List<PricingPreviewDto.Variant> variants = plan(products.get(id), request).stream()
                        .map(MerchantPricingService::row).toList();
                rows.add(new PricingPreviewDto.Product(id, true, null, null, variants));
            } catch (ApiException e) {
                rows.add(new PricingPreviewDto.Product(id, false, e.code(), text(e.code(), e.args()), List.of()));
            } catch (AccessDeniedException e) {
                rows.add(new PricingPreviewDto.Product(id, false, "auth.forbidden", text("auth.forbidden", null),
                        List.of()));
            }
        }
        return new PricingPreviewDto(rows);
    }

    /** Sets the rule on each product on its own; the result says per product what happened. */
    public List<BulkStatusResultDto> apply(PriceRuleRequest request) {
        requireChange(request);
        List<BulkStatusResultDto> results = new ArrayList<>();
        for (Long id : request.ids().stream().distinct().toList()) {
            try {
                results.add(new BulkStatusResultDto(id, true, eachProduct.execute(tx -> change(id, request)),
                        null, null));
            } catch (ApiException e) {
                results.add(refused(id, e.code(), e.args()));
            } catch (AccessDeniedException e) {
                // Another seller's product: the same 403 as one by one, without stopping the others.
                results.add(refused(id, "auth.forbidden", null));
            } catch (PessimisticLockingFailureException e) {
                results.add(refused(id, "conflict", null));
            }
        }
        return results;
    }

    private ProductStatus change(long id, PriceRuleRequest request) {
        for (Planned planned : plan(products.getForChange(id), request)) {
            MerchantVariantDto v = planned.variant();
            products.updateVariant(id, v.id(), new VariantRequest(v.id(), v.sku(), v.finenessId(),
                    decimal(v.weightGrams()), v.size(), PricingMode.METAL_LINKED, null, planned.rule(),
                    v.stockStatus()));
        }
        return products.get(id).status();
    }

    /** One variant with its new rule and what it gives today. */
    private record Planned(MerchantVariantDto variant, PricingRuleRequest rule, MetalPriceSnapshot quote,
            Breakdown price) {
    }

    /** The new rules of the product's variants; a refusal when there is nothing to change. */
    private List<Planned> plan(MerchantProductDto product, PriceRuleRequest request) {
        if (product.materialKind() == MaterialKind.FASHION) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.pricing_fashion");
        }
        List<Planned> planned = new ArrayList<>();
        for (MerchantVariantDto variant : product.variants()) {
            if (variant.pricingMode() == PricingMode.METAL_LINKED || request.linksFixed()) {
                planned.add(plan(variant, request));
            }
        }
        if (planned.isEmpty()) {
            throw new ApiException(HttpStatus.CONFLICT, "merchant.pricing_not_linked");
        }
        return planned;
    }

    private Planned plan(MerchantVariantDto variant, PriceRuleRequest request) {
        boolean linked = variant.rule() != null;
        if (!linked && request.markupPercent() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.pricing_markup_required", "markupPercent");
        }
        BigDecimal labor = linked ? decimal(variant.rule().laborPerGram()) : BigDecimal.ZERO;
        BigDecimal laborFixed = linked ? decimal(variant.rule().laborFixed()) : BigDecimal.ZERO;
        BigDecimal stone = linked ? decimal(variant.rule().stonePrice()) : BigDecimal.ZERO;
        BigDecimal markup = request.markupPercent() != null ? request.markupPercent()
                : decimal(variant.rule().markupPercent());
        MetalPriceSnapshot quote = quote(variant.metal());
        BigDecimal weight = decimal(variant.weightGrams());
        try {
            BigDecimal today = PricingEngine.price(weight, variant.fineness(), quote.getPricePerGram(),
                    new Rule(labor, laborFixed, stone, markup, null, null));
            BigDecimal min = request.minBelowPercent() != null
                    ? percentOf(today, HUNDRED.subtract(request.minBelowPercent()))
                    : linked ? decimal(variant.rule().minPrice()) : null;
            BigDecimal max = request.maxAbovePercent() != null
                    ? percentOf(today, HUNDRED.add(request.maxAbovePercent()))
                    : linked ? decimal(variant.rule().maxPrice()) : null;
            if (min != null && max != null && min.compareTo(max) > 0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.price_limits", "maxAbovePercent");
            }
            PricingRuleRequest rule = new PricingRuleRequest(labor, laborFixed, stone, markup, min, max);
            return new Planned(variant, rule, quote,
                    PricingEngine.breakdown(weight, variant.fineness(), quote.getPricePerGram(), rule.toRule()));
        } catch (ArithmeticException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.price_too_large", "markupPercent");
        }
    }

    private static PricingPreviewDto.Variant row(Planned planned) {
        MerchantVariantDto v = planned.variant();
        Breakdown price = planned.price();
        return new PricingPreviewDto.Variant(v.id(), v.sku(), v.size(), v.weightGrams(), v.metal(), v.fineness(),
                v.pricingMode(), azn(planned.quote().getPricePerGram()), planned.quote().getQuoteDate().toString(),
                v.price(), azn(price.metal()), azn(price.labor()), azn(price.stone()), azn(price.markup()),
                Decimal.of(planned.rule().markupPercent()), Decimal.of(planned.rule().minPrice()),
                Decimal.of(planned.rule().maxPrice()), price.clamped(), azn(price.total()));
    }

    private static void requireChange(PriceRuleRequest request) {
        if (request.markupPercent() == null && request.minBelowPercent() == null
                && request.maxAbovePercent() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.pricing_empty", "markupPercent");
        }
    }

    private MetalPriceSnapshot quote(Metal metal) {
        return snapshots.findFirstByMetalAndStatusOrderByQuoteDateDescIdDesc(metal, QuoteStatus.APPLIED)
                .filter(quote -> Currencies.AZN.equals(quote.getCurrency()))
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "merchant.pricing_no_quote"));
    }

    private BulkStatusResultDto refused(long id, String code, Object[] args) {
        return new BulkStatusResultDto(id, false, null, code, text(code, args));
    }

    private String text(String code, Object[] args) {
        return messages.getMessage("error." + code, args, code, LocaleContextHolder.getLocale());
    }

    private static BigDecimal percentOf(BigDecimal amount, BigDecimal percent) {
        return amount.multiply(percent).divide(HUNDRED).setScale(2, RoundingMode.HALF_UP);
    }

    private static MoneyDto azn(BigDecimal amount) {
        return MoneyDto.of(amount, Currencies.AZN);
    }

    private static BigDecimal decimal(String value) {
        return value == null || value.isBlank() ? null : new BigDecimal(value);
    }
}
