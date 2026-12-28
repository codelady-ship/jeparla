package az.jeparla.merchant;

import az.jeparla.common.persistence.LongIdEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

/**
 * A photo waiting to become a product (#129, #109, V23): from the phone camera, from many photos picked at
 * once, or taken out of a catalog PDF with the suggestions of its page. The image is in the private bucket. A TEXT
 * draft (#646) has values and no photo yet.
 */
@Entity
@Table(name = "product_drafts")
public class ProductDraft extends LongIdEntity {

    public enum Source {
        PHOTO,
        CAMERA,
        PDF,
        TEXT
    }

    @Column(name = "store_id", nullable = false, updatable = false)
    private Long storeId;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, updatable = false)
    private Source source;

    @Column(name = "image_key", updatable = false)
    private String imageKey;

    @Column(name = "content_type", updatable = false)
    private String contentType;

    @Column(name = "width", updatable = false)
    private Integer width;

    @Column(name = "height", updatable = false)
    private Integer height;

    @Column(name = "pdf_page", updatable = false)
    private Integer pdfPage;

    @Column(name = "suggested_name")
    private String suggestedName;

    @Column(name = "suggested_price")
    private BigDecimal suggestedPrice;

    @Column(name = "suggested_weight")
    private BigDecimal suggestedWeight;

    /**
     * The cleaned text of the PDF page (V67), or what the seller wrote about the photo in the chat (#611): the form
     * reads category, metal, fineness and description from it.
     */
    @Column(name = "page_text")
    private String pageText;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected ProductDraft() {
    }

    ProductDraft(Long storeId, Source source, String imageKey, String contentType, int width, int height,
            Integer pdfPage, DraftSuggestions suggestions, Instant createdAt) {
        this.storeId = storeId;
        this.source = source;
        this.imageKey = imageKey;
        this.contentType = contentType;
        this.width = width;
        this.height = height;
        this.pdfPage = pdfPage;
        if (suggestions != null) {
            this.suggestedName = suggestions.name();
            this.suggestedPrice = suggestions.price();
            this.suggestedWeight = suggestions.weight();
            this.pageText = suggestions.text();
        }
        this.createdAt = createdAt;
    }

    /** Values without a photo: the seller is asked for one. */
    static ProductDraft text(Long storeId, DraftSuggestions suggestions, Instant createdAt) {
        ProductDraft draft = new ProductDraft();
        draft.storeId = storeId;
        draft.source = Source.TEXT;
        draft.createdAt = createdAt;
        draft.describe(suggestions);
        return draft;
    }

    /** What the seller wrote about the photo (#611); replaces the text before it. */
    void describe(DraftSuggestions suggestions) {
        suggestedName = suggestions.name();
        suggestedPrice = suggestions.price();
        suggestedWeight = suggestions.weight();
        pageText = suggestions.text();
    }

    public Long getStoreId() {
        return storeId;
    }

    public Source getSource() {
        return source;
    }

    /** Null for a TEXT draft, like the type and the size. */
    public String getImageKey() {
        return imageKey;
    }

    public String getContentType() {
        return contentType;
    }

    public Integer getWidth() {
        return width;
    }

    public Integer getHeight() {
        return height;
    }

    public Integer getPdfPage() {
        return pdfPage;
    }

    public String getSuggestedName() {
        return suggestedName;
    }

    public BigDecimal getSuggestedPrice() {
        return suggestedPrice;
    }

    public BigDecimal getSuggestedWeight() {
        return suggestedWeight;
    }

    public String getPageText() {
        return pageText;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
