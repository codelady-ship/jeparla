package az.jeparla.campaign;

import static az.jeparla.common.persistence.Decimals.money;

import az.jeparla.common.persistence.TimestampedEntity;
import az.jeparla.store.Store;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;

/** A store's discount campaign (#360, V75). Its terms never change once created; the seller pauses or resumes it. */
@Entity
@Table(name = "campaigns")
public class Campaign extends TimestampedEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "store_id", nullable = false, updatable = false)
    private Store store;

    @Column(name = "name", nullable = false)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false)
    private CampaignKind kind;

    @Enumerated(EnumType.STRING)
    @Column(name = "discount_type", nullable = false)
    private DiscountType discountType;

    @Column(name = "discount_value", nullable = false, precision = 12, scale = 2)
    private BigDecimal discountValue;

    @Enumerated(EnumType.STRING)
    @Column(name = "floor_type", nullable = false)
    private FloorType floorType;

    @Column(name = "floor_value", nullable = false, precision = 12, scale = 2)
    private BigDecimal floorValue;

    @Column(name = "starts_on", nullable = false)
    private LocalDate startsOn;

    @Column(name = "ends_on", nullable = false)
    private LocalDate endsOn;

    @Column(name = "paused_at")
    private Instant pausedAt;

    @ElementCollection
    @CollectionTable(name = "campaign_products", joinColumns = @JoinColumn(name = "campaign_id"))
    @Column(name = "product_id", nullable = false)
    private Set<Long> productIds = new LinkedHashSet<>();

    protected Campaign() {
    }

    public Campaign(Store store, String name, CampaignPricing.Terms terms, Collection<Long> productIds) {
        this.store = store;
        this.name = name;
        this.kind = terms.kind();
        this.discountType = terms.discountType();
        this.discountValue = money(terms.discountValue());
        this.floorType = terms.floorType();
        this.floorValue = money(terms.floorValue());
        this.startsOn = terms.startsOn();
        this.endsOn = terms.endsOn();
        this.productIds.addAll(productIds);
    }

    public CampaignPricing.Terms terms() {
        return new CampaignPricing.Terms(kind, discountType, discountValue, floorType, floorValue, startsOn, endsOn);
    }

    public CampaignStatus statusOn(LocalDate day) {
        if (day.isAfter(endsOn)) {
            return CampaignStatus.ENDED;
        }
        if (pausedAt != null) {
            return CampaignStatus.PAUSED;
        }
        return day.isBefore(startsOn) ? CampaignStatus.SCHEDULED : CampaignStatus.RUNNING;
    }

    public void pause(Instant now) {
        if (pausedAt == null) {
            pausedAt = now;
        }
    }

    public void resume() {
        pausedAt = null;
    }

    public Store getStore() {
        return store;
    }

    public String getName() {
        return name;
    }

    public CampaignKind getKind() {
        return kind;
    }

    public DiscountType getDiscountType() {
        return discountType;
    }

    public BigDecimal getDiscountValue() {
        return discountValue;
    }

    public FloorType getFloorType() {
        return floorType;
    }

    public BigDecimal getFloorValue() {
        return floorValue;
    }

    public LocalDate getStartsOn() {
        return startsOn;
    }

    public LocalDate getEndsOn() {
        return endsOn;
    }

    public Instant getPausedAt() {
        return pausedAt;
    }

    public Set<Long> getProductIds() {
        return productIds;
    }
}
