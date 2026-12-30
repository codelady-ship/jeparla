package az.jeparla.merchant;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.intake.IntakeService;
import az.jeparla.notification.NotificationKind;
import az.jeparla.product.Metal;
import az.jeparla.sample.SampleLinks;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.ProductRow;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.SampleService;
import az.jeparla.sample.SampleStores;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hands a sample page (#646) to the store that is being opened with its link: the address, the profile texts and the
 * products. The products become photo drafts, which the chat asks about one by one, so what is missing (a fineness, a
 * weight) is said by the seller and every product still goes through the ordinary review. Photos and clips made with AI
 * are not handed over as if they were the seller's own: they join the product, still marked, with the seller's own
 * photo ({@link SamplePhotos}). A product that has no other photo comes with its values, and the chat asks for one.
 */
@Component
class SampleTakeOver {

    private static final Map<Metal, String> METALS = Map.of(Metal.GOLD, "Qızıl", Metal.SILVER, "Gümüş",
            Metal.PLATINUM, "Platin", Metal.PALLADIUM, "Palladium");

    private final SampleLinks links;
    private final SampleStores samples;
    private final SampleService sampleService;
    private final StoreRepository stores;
    private final ProductDraftRepository drafts;
    private final IntakeService intake;
    private final AuditService audit;
    private final MessageSource messages;

    SampleTakeOver(SampleLinks links, SampleStores samples, SampleService sampleService, StoreRepository stores,
            ProductDraftRepository drafts, IntakeService intake, AuditService audit,
            MessageSource messages) {
        this.links = links;
        this.samples = samples;
        this.sampleService = sampleService;
        this.stores = stores;
        this.drafts = drafts;
        this.intake = intake;
        this.audit = audit;
        this.messages = messages;
    }

    /**
     * The page of the link, locked. A store that took it before and was refused gives the address back.
     *
     * @throws az.jeparla.common.error.ApiException 409 {@code sample.link_invalid}
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public StoreRow open(String token) {
        StoreRow page = links.use(token);
        if (page.storeId() != null) {
            stores.findById(page.storeId()).filter(store -> store.getSlug().equals(page.data().slug()))
                    .ifPresent(refused -> {
                        refused.setSlug(Slugs.withSuffix(page.data().slug(), 6));
                        stores.flush();
                    });
        }
        return page;
    }

    /** After {@code store} is saved: the link is used up, the products are its drafts and the admins know. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void hand(StoreRow page, Store store, Instant now) {
        boolean waited = intake.lockAndCheck(store.getId());
        samples.claim(page.id(), store.getId(), now);
        if (page.storeId() != null) {
            samples.moveDrafts(page.id(), page.storeId(), store.getId());
            samples.takeBack(page.id(), page.storeId());
        }
        Map<Long, List<ImageRow>> photos = samples.images(page.id()).stream().filter(image -> !image.aiGenerated())
                .collect(Collectors.groupingBy(ImageRow::productId));
        for (ProductRow product : samples.products(page.id())) {
            // One draft per product: the chat makes a product of each.
            DraftSuggestions values = MerchantDraftService.suggestions(text(product));
            if (samples.draftOf(product.id(), store.getId()).isPresent()) {
                continue;
            }
            // The photo of a hidden product was turned down, and the private file of one a refused store has used is
            // gone: the chat asks for another.
            ProductDraft draft = photos.getOrDefault(product.id(), List.of()).stream().findFirst()
                    .filter(image -> product.hiddenBy() == null && !image.handedOver()).map(image -> {
                        samples.markHandedOver(image.id());
                        return new ProductDraft(store.getId(), ProductDraft.Source.PHOTO, image.storageKey(),
                                image.contentType(), image.width(), image.height(), null, values, now);
                    }).orElseGet(() -> ProductDraft.text(store.getId(), values, now));
            samples.setDraft(product.id(), drafts.save(draft).getId());
        }
        intake.changed(store, waited, now);
        audit.record("SAMPLE_STORE_CLAIMED", AuditTargetType.SAMPLE_STORE, page.id(), page.data().name(), null,
                "{\"storeId\":" + store.getId() + "}");
        sampleService.tellAdmins(NotificationKind.SAMPLE_STORE_CLAIMED, page.data().name());
    }

    /**
     * The product as a seller would write it to the chat; the values nobody knows are simply not there. The chat knows
     * the text by its second line and takes the category, metal and material from their lines only (#737).
     */
    String text(ProductRow product) {
        ProductData d = product.data();
        StringBuilder text = new StringBuilder(d.nameAz());
        if (product.categorySlug() != null) {
            text.append("\nKateqoriya: ").append(product.categorySlug());
        }
        if (d.material() != null) {
            text.append("\nMaterial: ").append(messages.getMessage("import.material." + d.material(), null,
                    Locale.of("az")).split("\\|")[0]);
        }
        if (d.metal() != null) {
            text.append("\nMetal: ").append(METALS.get(d.metal()));
            if (d.fineness() != null) {
                text.append(' ').append(d.fineness());
            }
        }
        if (d.weightGrams() != null) {
            text.append("\nÇəki: ").append(plain(d.weightGrams())).append(" q");
        }
        if (d.price() != null) {
            text.append("\nQiymət: ").append(plain(d.price())).append(" AZN");
        }
        if (d.size() != null) {
            text.append("\nÖlçü: ").append(d.size());
        }
        if (d.descriptionAz() != null) {
            text.append('\n').append(d.descriptionAz());
        }
        return text.toString();
    }

    private static String plain(BigDecimal value) {
        return value.stripTrailingZeros().toPlainString();
    }
}
