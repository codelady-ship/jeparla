package az.jeparla.product;

import az.jeparla.clip.ClipRenderer;
import az.jeparla.clip.ClipWorker;
import az.jeparla.collection.OccasionCollection;
import az.jeparla.common.i18n.LocalizedText;
import az.jeparla.common.persistence.TimestampedEntity;
import az.jeparla.indexnow.CatalogChangeListener;
import az.jeparla.store.Store;
import az.jeparla.verification.CheckStatus;
import jakarta.persistence.AttributeOverride;
import jakarta.persistence.AttributeOverrides;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PostLoad;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.hibernate.annotations.SQLRestriction;

/**
 * A catalog item of one store. Products are never deleted (PLAN 5.2): {@link #softDelete}
 * makes them INACTIVE with {@code deleted_at}; a database trigger rejects DELETE, and the
 * repository has no delete method.
 *
 * <p>Collections are lazy. The public listing loads them in batches
 * ({@code hibernate.default_batch_fetch_size}), so a page costs a fixed number of queries.
 */
@Entity
@EntityListeners(CatalogChangeListener.class)
@Table(name = "products")
public class Product extends TimestampedEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "store_id", nullable = false, updatable = false)
    private Store store;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false)
    private Category category;

    @Column(name = "slug", nullable = false, unique = true)
    private String slug;

    /** The seller writes the Azerbaijani name; en/ru are optional and fall back to az. */
    @Embedded
    @AttributeOverrides({
            @AttributeOverride(name = "az", column = @Column(name = "name_az", nullable = false)),
            @AttributeOverride(name = "en", column = @Column(name = "name_en")),
            @AttributeOverride(name = "ru", column = @Column(name = "name_ru"))
    })
    private LocalizedText name;

    @Embedded
    @AttributeOverrides({
            @AttributeOverride(name = "az", column = @Column(name = "description_az")),
            @AttributeOverride(name = "en", column = @Column(name = "description_en")),
            @AttributeOverride(name = "ru", column = @Column(name = "description_ru"))
    })
    private LocalizedText description;

    /** PRECIOUS or FASHION (#128); fixed at creation (the variants copy it, V13). */
    @Enumerated(EnumType.STRING)
    @Column(name = "material_kind", nullable = false, updatable = false)
    private MaterialKind materialKind = MaterialKind.PRECIOUS;

    /** Who the piece is for (#121): picks the AI model and prompt of an on-model image. */
    @Enumerated(EnumType.STRING)
    @Column(name = "audience", nullable = false)
    private Audience audience = Audience.UNISEX;

    /** The precious metal; null for a FASHION product (CHECK {@code products_metal_by_kind}). */
    @Enumerated(EnumType.STRING)
    @Column(name = "metal")
    private Metal metal;

    /** The same design in another metal of the same store (V70), or null; set by MerchantMetalSiblings. */
    @Column(name = "metal_sibling_id")
    private Long metalSiblingId;

    /** Main material of a FASHION product; null for PRECIOUS. */
    @Enumerated(EnumType.STRING)
    @Column(name = "material")
    private FashionMaterial material;

    /** When the seller confirmed "this is not a precious metal" (FASHION only). */
    @Column(name = "not_precious_confirmed_at")
    private Instant notPreciousConfirmedAt;

    /** The seller hid this APPROVED product; only then may the seller show it again without a review. */
    /** Optional sizes in millimetres (#174, V46). */
    @Column(name = "width_mm", precision = 6, scale = 2)
    private BigDecimal widthMm;

    @Column(name = "thickness_mm", precision = 6, scale = 2)
    private BigDecimal thicknessMm;

    @Column(name = "length_mm", precision = 6, scale = 2)
    private BigDecimal lengthMm;

    @Column(name = "diameter_mm", precision = 6, scale = 2)
    private BigDecimal diameterMm;

    /** Up to 5 key features (#174, V46), one per line; null when none. */
    @Column(name = "key_features")
    private String keyFeatures;

    /** The short video (#117, V64): all seven columns are set or none (CHECK {@code products_video_all_or_none}). */
    @Column(name = "video_key", unique = true)
    private String videoKey;

    @Column(name = "video_content_type")
    private String videoContentType;

    @Column(name = "video_size_bytes")
    private Long videoSizeBytes;

    @Column(name = "video_duration_ms")
    private Integer videoDurationMs;

    @Column(name = "video_width")
    private Integer videoWidth;

    @Column(name = "video_height")
    private Integer videoHeight;

    @Column(name = "video_ai_generated")
    private Boolean videoAiGenerated;

    /** The clip made from the photos (#516, V89); written by the clip worker only, never by an update here. */
    @Column(name = "clip_key", insertable = false, updatable = false)
    private String clipKey;

    @Column(name = "clip_size_bytes", insertable = false, updatable = false)
    private Long clipSizeBytes;

    @Column(name = "clip_ai_generated", insertable = false, updatable = false)
    private Boolean clipAiGenerated;

    @Column(name = "hidden_by_seller", nullable = false)
    private boolean hiddenBySeller;

    /** Idempotency-Key of the request that created the product (#39), or null. */
    @Column(name = "idempotency_key", updatable = false)
    private UUID idempotencyKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private ProductStatus status = ProductStatus.DRAFT;

    @Column(name = "review_note")
    private String reviewNote;

    /** Physical expertise check of this product (PLAN 5.9). */
    @Enumerated(EnumType.STRING)
    @Column(name = "expertise_status", nullable = false)
    private CheckStatus expertiseStatus = CheckStatus.NONE;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    /**
     * When the seller of a store that is still being checked sent this DRAFT to review (V79): it goes to review
     * with this time once the store may submit. Null otherwise.
     */
    @Column(name = "review_requested_at")
    private Instant reviewRequestedAt;

    @Column(name = "published_at")
    private Instant publishedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    /** Public when this persistence context loaded it (#62): a page that just went away is announced too. */
    @Transient
    private boolean publicWhenLoaded;

    /** Generated by PostgreSQL from the folded az/en/ru names. */
    @Column(name = "search_text", insertable = false, updatable = false)
    private String searchText;

    @OneToMany(mappedBy = "product", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC, id ASC")
    private List<ProductImage> images = new ArrayList<>();

    /** Live variants only; removed ones stay in the table for the price history. */
    @OneToMany(mappedBy = "product", cascade = {CascadeType.PERSIST, CascadeType.MERGE})
    @SQLRestriction("deleted_at IS NULL")
    @OrderBy("id ASC")
    private List<ProductVariant> variants = new ArrayList<>();

    @OneToMany(mappedBy = "product", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC, id ASC")
    private List<ProductStone> stones = new ArrayList<>();

    /** Hallmark and label photos (#106), at most one of each kind; not part of the gallery. */
    @OneToMany(mappedBy = "product", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("kind ASC")
    private List<ProductEvidencePhoto> evidencePhotos = new ArrayList<>();

    /** Occasion collections the seller tagged it with (#115, V63); hidden ones are kept while hidden. */
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "collection_products", joinColumns = @JoinColumn(name = "product_id"),
            inverseJoinColumns = @JoinColumn(name = "collection_id"))
    private Set<OccasionCollection> collections = new HashSet<>();

    protected Product() {
    }

    public Product(Store store, Category category, String slug, LocalizedText name, Metal metal) {
        this.store = store;
        this.category = category;
        this.slug = slug;
        this.name = name;
        this.metal = Objects.requireNonNull(metal, "metal");
    }

    /**
     * A bijouterie or handmade product (#128): no metal and no fineness, a material, FIXED prices only. The
     * seller confirmed at {@code confirmedAt} that it is not a precious metal.
     */
    public static Product fashion(Store store, Category category, String slug, LocalizedText name,
            FashionMaterial material, Instant confirmedAt) {
        Product product = new Product();
        product.store = store;
        product.category = category;
        product.slug = slug;
        product.name = name;
        product.materialKind = MaterialKind.FASHION;
        product.material = Objects.requireNonNull(material, "material");
        product.notPreciousConfirmedAt = Objects.requireNonNull(confirmedAt, "confirmedAt");
        return product;
    }

    // ------------------------------------------------------------------ lifecycle

    /**
     * Visible in the public catalog. FASHION (bijouterie) products are public too (#128): the public DTOs carry
     * {@code materialKind}, so the catalog shows them in their own section with a clear badge.
     */
    public boolean isPublic() {
        return status == ProductStatus.APPROVED && deletedAt == null;
    }

    @PostLoad
    void rememberVisibility() {
        publicWhenLoaded = isPublic();
    }

    /** Whether it was public when loaded (false for a product created in this transaction). */
    public boolean wasPublicWhenLoaded() {
        return publicWhenLoaded;
    }

    public boolean isDeleted() {
        return deletedAt != null;
    }

    public void submitForReview(Instant now) {
        requireNotDeleted();
        this.status = ProductStatus.IN_REVIEW;
        this.submittedAt = now;
        this.reviewRequestedAt = null;
        this.hiddenBySeller = false;
    }

    /**
     * The seller sends the product to review while the store is still being checked: a private DRAFT that waits for
     * the store. Asking again keeps the first time.
     */
    public void requestReview(Instant now) {
        requireNotDeleted();
        this.status = ProductStatus.DRAFT;
        this.hiddenBySeller = false;
        if (reviewRequestedAt == null) {
            this.reviewRequestedAt = now;
        }
    }

    /** Back to a private draft: the seller withdrew it from review, or edited a product hidden earlier. */
    public void backToDraft() {
        requireNotDeleted();
        this.status = ProductStatus.DRAFT;
        this.reviewRequestedAt = null;
        this.hiddenBySeller = false;
    }

    /** Publishes the product. The first publication date is kept on re-approval. */
    public void approve(Instant now) {
        requireNotDeleted();
        this.status = ProductStatus.APPROVED;
        this.reviewNote = null;
        this.hiddenBySeller = false;
        if (publishedAt == null) {
            this.publishedAt = now;
        }
    }

    /** The seller hides an APPROVED product (INACTIVE); {@link #showAgain} reverses it without a review. */
    public void hideBySeller() {
        requireNotDeleted();
        if (status != ProductStatus.APPROVED) {
            throw new IllegalStateException("Only an APPROVED product can be hidden, product " + getId() + " is " + status);
        }
        this.status = ProductStatus.INACTIVE;
        this.hiddenBySeller = true;
    }

    /** Shows a product its seller hid, as it was approved. Never a product an admin deactivated. */
    public void showAgain() {
        requireNotDeleted();
        if (status != ProductStatus.INACTIVE || !hiddenBySeller) {
            throw new IllegalStateException("Product " + getId() + " was not hidden by its seller");
        }
        this.status = ProductStatus.APPROVED;
        this.hiddenBySeller = false;
    }

    public void returnToSeller(String note) {
        requireNotDeleted();
        this.status = ProductStatus.RETURNED;
        this.reviewNote = note;
    }

    /** Admin decision: the product is taken down; its seller cannot simply show it again. */
    public void deactivate(String note) {
        this.status = ProductStatus.INACTIVE;
        this.reviewNote = note;
        this.hiddenBySeller = false;
    }

    /** "Deleting" a product: INACTIVE + {@code deleted_at}. Idempotent. */
    public void softDelete(Instant now) {
        this.status = ProductStatus.INACTIVE;
        this.reviewRequestedAt = null;
        this.hiddenBySeller = false;
        if (deletedAt == null) {
            this.deletedAt = now;
        }
    }

    private void requireNotDeleted() {
        if (deletedAt != null) {
            throw new IllegalStateException("Product " + getId() + " is deleted");
        }
    }

    // ------------------------------------------------------------------ children

    public void addImage(ProductImage image) {
        image.attachTo(this);
        images.add(image);
    }

    public void removeImage(ProductImage image) {
        images.remove(image);
    }

    /** Adds a hallmark or label photo; remove (and flush) the one of the same kind first. */
    public void addEvidencePhoto(ProductEvidencePhoto photo) {
        if (evidencePhoto(photo.getKind()).isPresent()) {
            throw new IllegalStateException("Product " + getId() + " already has a " + photo.getKind() + " photo");
        }
        photo.attachTo(this);
        evidencePhotos.add(photo);
    }

    public void removeEvidencePhoto(ProductEvidencePhoto photo) {
        evidencePhotos.remove(photo);
    }

    public Optional<ProductEvidencePhoto> evidencePhoto(EvidenceKind kind) {
        return evidencePhotos.stream().filter(photo -> photo.getKind() == kind).findFirst();
    }

    /** The short video of the product (#117), or empty. */
    public Optional<ProductVideo> getVideo() {
        return videoKey == null ? Optional.empty()
                : Optional.of(new ProductVideo(videoKey, videoContentType, videoSizeBytes, videoDurationMs, videoWidth,
                        videoHeight, videoAiGenerated));
    }

    /** The clip made from the photos of the product (#516), or empty until it is ready. */
    public Optional<ProductVideo> getClip() {
        return clipKey == null ? Optional.empty()
                : Optional.of(new ProductVideo(clipKey, ClipWorker.CONTENT_TYPE, clipSizeBytes,
                        ClipRenderer.SECONDS * 1000, ClipRenderer.WIDTH, ClipRenderer.HEIGHT, clipAiGenerated));
    }

    /** Sets the one video of the product, replacing the one it had. */
    public void setVideo(ProductVideo video) {
        Objects.requireNonNull(video, "video");
        this.videoKey = video.storageKey();
        this.videoContentType = video.contentType();
        this.videoSizeBytes = video.sizeBytes();
        this.videoDurationMs = video.durationMs();
        this.videoWidth = video.width();
        this.videoHeight = video.height();
        this.videoAiGenerated = video.aiGenerated();
    }

    public void removeVideo() {
        this.videoKey = null;
        this.videoContentType = null;
        this.videoSizeBytes = null;
        this.videoDurationMs = null;
        this.videoWidth = null;
        this.videoHeight = null;
        this.videoAiGenerated = null;
    }

    public void addVariant(ProductVariant variant) {
        requireFitting(variant.getFineness(), variant.getPricingMode());
        variant.attachTo(this);
        variants.add(variant);
    }

    /** Variants are soft-deleted: the row stays for the price history and frees its SKU. */
    public void removeVariant(ProductVariant variant, Instant now) {
        variant.markDeleted(now);
        variants.remove(variant);
    }

    public void addStone(ProductStone stone) {
        stone.attachTo(this);
        stones.add(stone);
    }

    public void removeStone(ProductStone stone) {
        stones.remove(stone);
    }

    /** The variant with the lowest price ("priceFrom" of the catalog card). */
    public Optional<ProductVariant> cheapestVariant() {
        return variants.stream()
                .min(Comparator.comparing(ProductVariant::getPrice).thenComparing(ProductVariant::getId,
                        Comparator.nullsLast(Comparator.naturalOrder())));
    }

    public List<ProductImage> getImages() {
        return Collections.unmodifiableList(images);
    }

    public List<ProductVariant> getVariants() {
        return Collections.unmodifiableList(variants);
    }

    public List<ProductStone> getStones() {
        return Collections.unmodifiableList(stones);
    }

    public List<ProductEvidencePhoto> getEvidencePhotos() {
        return Collections.unmodifiableList(evidencePhotos);
    }

    /** The occasion tags (#115); change them with {@link #setCollections}. */
    public Set<OccasionCollection> getCollections() {
        return Collections.unmodifiableSet(collections);
    }

    /** Replaces the occasion tags (#115). */
    public void setCollections(Set<OccasionCollection> tags) {
        collections.retainAll(tags);
        collections.addAll(tags);
    }

    // ------------------------------------------------------------------ accessors

    public BigDecimal getWidthMm() {
        return widthMm;
    }

    public BigDecimal getThicknessMm() {
        return thicknessMm;
    }

    public BigDecimal getLengthMm() {
        return lengthMm;
    }

    public BigDecimal getDiameterMm() {
        return diameterMm;
    }

    /** Sizes in mm (#174); a null value clears it. */
    public void setDimensions(BigDecimal widthMm, BigDecimal thicknessMm, BigDecimal lengthMm,
            BigDecimal diameterMm) {
        this.widthMm = widthMm;
        this.thicknessMm = thicknessMm;
        this.lengthMm = lengthMm;
        this.diameterMm = diameterMm;
    }

    /** Key features (#174), in the seller's order; empty when none. */
    public List<String> getKeyFeatures() {
        return keyFeatures == null || keyFeatures.isBlank() ? List.of() : List.of(keyFeatures.split("\n"));
    }

    public void setKeyFeatures(List<String> features) {
        this.keyFeatures = features == null || features.isEmpty() ? null : String.join("\n", features);
    }

    public Store getStore() {
        return store;
    }

    public Category getCategory() {
        return category;
    }

    public void setCategory(Category category) {
        this.category = category;
    }

    public String getSlug() {
        return slug;
    }

    public void setSlug(String slug) {
        this.slug = slug;
    }

    public LocalizedText getName() {
        return name;
    }

    public void setName(LocalizedText name) {
        this.name = name;
    }

    public LocalizedText getDescription() {
        return description;
    }

    public void setDescription(LocalizedText description) {
        this.description = description;
    }

    public Metal getMetal() {
        return metal;
    }

    public Long getMetalSiblingId() {
        return metalSiblingId;
    }

    /** The only pair the owner asked for (2026-11-25): one product in gold, the other in silver. */
    public static boolean goldAndSilver(Metal metal, Metal other) {
        return metal == Metal.GOLD && other == Metal.SILVER || metal == Metal.SILVER && other == Metal.GOLD;
    }

    /** Links (or with null unlinks) the same design in another metal; the caller keeps both sides in step. */
    public void setMetalSiblingId(Long metalSiblingId) {
        this.metalSiblingId = metalSiblingId;
    }

    /**
     * Changes the metal of a PRECIOUS product. Every live variant must move to a fineness of the new metal in
     * the same transaction: the database checks the pair at commit (V10, deferred foreign key).
     */
    public void setMetal(Metal metal) {
        if (materialKind != MaterialKind.PRECIOUS) {
            throw new IllegalStateException("A FASHION product has no metal: product " + getId());
        }
        this.metal = Objects.requireNonNull(metal, "metal");
    }

    /**
     * A variant's fineness must be of this product's metal (#122; the database enforces it too). The
     * variants of a FASHION product have no fineness and a FIXED price (#128, V13).
     */
    void requireFitting(Fineness fineness, PricingMode pricingMode) {
        if (materialKind == MaterialKind.FASHION) {
            if (fineness != null || pricingMode != PricingMode.FIXED) {
                throw new IllegalArgumentException("A FASHION product has no fineness and FIXED prices only");
            }
            return;
        }
        if (fineness == null) {
            throw new IllegalArgumentException("A variant of a PRECIOUS product needs a fineness");
        }
        if (fineness.getMetal() != metal) {
            throw new IllegalArgumentException(
                    "Fineness " + fineness.getLabel() + " is " + fineness.getMetal() + ", the product is " + metal);
        }
    }

    public MaterialKind getMaterialKind() {
        return materialKind;
    }

    public Audience getAudience() {
        return audience;
    }

    public void setAudience(Audience audience) {
        this.audience = java.util.Objects.requireNonNull(audience);
    }

    public FashionMaterial getMaterial() {
        return material;
    }

    /** The material of a FASHION product. */
    public void setMaterial(FashionMaterial material) {
        if (materialKind != MaterialKind.FASHION) {
            throw new IllegalStateException("Only a FASHION product has a material: product " + getId());
        }
        this.material = Objects.requireNonNull(material, "material");
    }

    public Instant getNotPreciousConfirmedAt() {
        return notPreciousConfirmedAt;
    }

    public boolean isHiddenBySeller() {
        return hiddenBySeller;
    }

    public UUID getIdempotencyKey() {
        return idempotencyKey;
    }

    public void setIdempotencyKey(UUID idempotencyKey) {
        this.idempotencyKey = idempotencyKey;
    }

    public ProductStatus getStatus() {
        return status;
    }

    public String getReviewNote() {
        return reviewNote;
    }

    public CheckStatus getExpertiseStatus() {
        return expertiseStatus;
    }

    /** Refused for a FASHION product (#128): there is nothing to certify, so it never shows that badge. */
    public void setExpertiseStatus(CheckStatus expertiseStatus) {
        if (materialKind == MaterialKind.FASHION && expertiseStatus != CheckStatus.NONE) {
            throw new IllegalStateException("A FASHION product has no expertise check: product " + getId());
        }
        this.expertiseStatus = expertiseStatus;
    }

    public Instant getSubmittedAt() {
        return submittedAt;
    }

    public Instant getReviewRequestedAt() {
        return reviewRequestedAt;
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public String getSearchText() {
        return searchText;
    }
}
