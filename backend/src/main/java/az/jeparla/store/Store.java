package az.jeparla.store;

import jakarta.persistence.ElementCollection;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.OrderColumn;
import az.jeparla.auth.User;
import az.jeparla.common.i18n.LocalizedText;
import az.jeparla.common.persistence.Decimals;
import az.jeparla.common.persistence.TimestampedEntity;
import az.jeparla.indexnow.CatalogChangeListener;
import az.jeparla.verification.CheckStatus;
import jakarta.persistence.AttributeOverride;
import jakarta.persistence.AttributeOverrides;
import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PostLoad;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * A jewelry store (PLAN 5.6). Owned by one merchant; the owner never changes through the API.
 * Ownership checks (#34, #39) compare {@code owner.id} with the signed-in user.
 *
 * <p>An update writes only the changed columns (#390): a seller's profile change must not write back the status an
 * admin changed meanwhile.
 */
@Entity
@DynamicUpdate
@EntityListeners(CatalogChangeListener.class)
@Table(name = "stores")
public class Store extends TimestampedEntity {

    private static final BigDecimal MAX_LATITUDE = BigDecimal.valueOf(90);
    private static final BigDecimal MAX_LONGITUDE = BigDecimal.valueOf(180);

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false, updatable = false)
    private User owner;

    @Column(name = "slug", nullable = false, unique = true)
    private String slug;

    /** A proper name: the same in every language. */
    @Column(name = "name", nullable = false)
    private String name;

    @Embedded
    @AttributeOverrides({
            @AttributeOverride(name = "az", column = @Column(name = "description_az")),
            @AttributeOverride(name = "en", column = @Column(name = "description_en")),
            @AttributeOverride(name = "ru", column = @Column(name = "description_ru"))
    })
    private LocalizedText description;

    @Column(name = "city", nullable = false)
    private String city;

    @Column(name = "address", nullable = false)
    private String address;

    /** E.164, used for wa.me links. */
    @Column(name = "whatsapp", nullable = false)
    private String whatsapp;

    @Column(name = "phone")
    private String phone;

    @Column(name = "social")
    private String social;

    /** Instagram handle without "@" (#349, V72); null when the store has none. */
    @Column(name = "instagram")
    private String instagram;

    /** schema.org openingHours, e.g. "Mo-Fr 10:00-19:00; Sa 11:00-17:00". */
    @Column(name = "opening_hours")
    private String openingHours;

    /** Services the store says it offers (#174, V46); its own statement, not a Jeparla guarantee. */
    @Column(name = "service_resize", nullable = false)
    private boolean serviceResize;

    @Column(name = "service_engraving", nullable = false)
    private boolean serviceEngraving;

    @Column(name = "service_gift_wrap", nullable = false)
    private boolean serviceGiftWrap;

    @Column(name = "service_delivery", nullable = false)
    private boolean serviceDelivery;

    @Column(name = "service_returns", nullable = false)
    private boolean serviceReturns;

    /** The store's return terms in its own words (#174), at most 500 characters; null when none. */
    @Column(name = "return_policy")
    private String returnPolicy;

    /** Whether the store says it makes pieces to order (#108, V55); null when not declared. */
    @Column(name = "made_to_order")
    private Boolean madeToOrder;

    /** Usual days to make a piece; only with {@code madeToOrder = true}. */
    @JdbcTypeCode(SqlTypes.SMALLINT)
    @Column(name = "made_to_order_days")
    private Integer madeToOrderDays;

    /** What the store says it buys from people and repairs (V81); its own statement, not a Jeparla guarantee. */
    @Column(name = "buys_gold", nullable = false)
    private boolean buysGold;

    @Column(name = "buys_silver", nullable = false)
    private boolean buysSilver;

    @Column(name = "buys_diamond", nullable = false)
    private boolean buysDiamond;

    @Column(name = "repairs_gold", nullable = false)
    private boolean repairsGold;

    @Column(name = "repairs_silver", nullable = false)
    private boolean repairsSilver;

    @Column(name = "repairs_diamond", nullable = false)
    private boolean repairsDiamond;

    /** What the store says it makes to order (V83); only with a tax ID. */
    @Column(name = "makes_gold", nullable = false)
    private boolean makesGold;

    @Column(name = "makes_silver", nullable = false)
    private boolean makesSilver;

    @Column(name = "makes_diamond", nullable = false)
    private boolean makesDiamond;

    /** Public name of the person who repairs or makes jewelry; null when not given. */
    @Column(name = "repair_contact_name")
    private String repairContactName;

    /** Public number for repairs and orders, E.164; null: the store's WhatsApp number is shown. */
    @Column(name = "repair_contact_phone")
    private String repairContactPhone;

    /** Public name of the manager at the main address (#474, V85); null when not given. */
    @Column(name = "contact_name")
    private String contactName;

    /** The store's other addresses in the seller's order (#474, V85). */
    @ElementCollection
    @CollectionTable(name = "store_branches", joinColumns = @JoinColumn(name = "store_id"))
    @OrderColumn(name = "position")
    private List<StoreBranch> branches = new ArrayList<>();

    /** Product page price breakdown (#104, V45): labor and markup as two lines instead of one. */
    @Column(name = "split_labor_markup", nullable = false)
    private boolean splitLaborMarkup;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    /** Object key in the public bucket, never a full URL. */
    @Column(name = "logo_key")
    private String logoKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "legal_type", nullable = false)
    private LegalType legalType;

    /** VOEN: 10 digits, or null for a bijouterie store that applied without one (#317, V71). */
    @Column(name = "tax_id")
    private String taxId;

    @Column(name = "tax_id_changed_at")
    private Instant taxIdChangedAt;

    /** When an admin confirmed the changed VOEN (#478, V86); null after a change: not looked at yet. */
    @Column(name = "tax_id_checked_at")
    private Instant taxIdCheckedAt;

    /** The VOEN before the open change; null when there was none. */
    @Column(name = "tax_id_before")
    private String taxIdBefore;

    /** Registered name of the seller for the store page (ET 5.3, V59), or null when not provided. */
    @Column(name = "legal_name")
    private String legalName;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private StoreStatus status = StoreStatus.PENDING;

    /** Public when this persistence context loaded it (#62): a store page that just went away is announced too. */
    @Transient
    private boolean publicWhenLoaded;

    @Column(name = "status_note")
    private String statusNote;

    @Column(name = "legal_hold_at")
    private Instant legalHoldAt;

    @Column(name = "legal_hold_reason")
    private String legalHoldReason;

    @Enumerated(EnumType.STRING)
    @Column(name = "seller_status", nullable = false)
    private CheckStatus sellerStatus = CheckStatus.NONE;

    @Enumerated(EnumType.STRING)
    @Column(name = "documents_status", nullable = false)
    private CheckStatus documentsStatus = CheckStatus.NONE;

    @Enumerated(EnumType.STRING)
    @Column(name = "identity_status", nullable = false)
    private CheckStatus identityStatus = CheckStatus.NONE;

    @Column(name = "approved_at")
    private Instant approvedAt;

    /** What the store sells (#128); FASHION stores have no documents check (CHECK, V13). */
    @Enumerated(EnumType.STRING)
    @Column(name = "seller_kind", nullable = false)
    private SellerKind sellerKind = SellerKind.PRECIOUS;

    /** Idempotency-Key of the request that created the store (#39), or null. */
    @Column(name = "idempotency_key", updatable = false)
    private UUID idempotencyKey;

    /**
     * Code of the shareable catalog link {@code /s/<code>} (#100, V20): random and independent of the slug. Only
     * the owner replaces it ({@link #replaceShareCode}).
     */
    @Column(name = "share_code", nullable = false, unique = true)
    private String shareCode;

    /** Version of the seller code of conduct last accepted (#107, V51), or null. See {@link SellerCode}. */
    @Column(name = "code_version")
    private Integer codeVersion;

    /** When {@link #codeVersion} was accepted, or null. */
    @Column(name = "code_accepted_at")
    private Instant codeAcceptedAt;

    /** Version of the seller terms accepted together with {@link #codeVersion} (V58), or null. */
    @Column(name = "terms_version")
    private Integer termsVersion;

    /** When the seller closed the cabinet's first-visit guide (#301, V65), or null. */
    @Column(name = "guide_dismissed_at")
    private Instant guideDismissedAt;

    /** Videos of the store's pieces on Jeparla's own pages (#611, V100), or null when the seller was never told. */
    @Enumerated(EnumType.STRING)
    @Column(name = "video_sharing")
    private VideoSharing videoSharing;

    @Column(name = "video_sharing_at")
    private Instant videoSharingAt;

    /** Plan and the day it ends (#397, V77); changed only by an admin, with the row locked. */
    @Embedded
    private StorePlanPeriod planPeriod;

    /** Generated by PostgreSQL: {@code jeparla_fold(name || ' ' || city)}. */
    @Column(name = "search_text", insertable = false, updatable = false)
    private String searchText;

    /**
     * The status note of a store suspended for a suspected forgery (#138): internal, admins only. The seller reads the
     * neutral notice they were sent (docs/legal/sellers-liability.md), so {@link #getSellerStatusNote} leaves it out.
     */
    public static final String SUSPENSION_NOTE = "AUTHENTICITY review";

    protected Store() {
    }

    public Store(User owner, String slug, String name, String city, String address, String whatsapp,
            LegalType legalType, String taxId) {
        this.owner = owner;
        this.slug = slug;
        this.name = name;
        this.city = city;
        this.address = address;
        this.whatsapp = whatsapp;
        this.legalType = legalType;
        this.taxId = taxId;
        this.shareCode = ShareCodes.random();
        this.planPeriod = StorePlanPeriod.freeStart(LocalDate.now(StorePlanPeriod.ZONE));
    }

    public StorePlanPeriod getPlanPeriod() {
        return planPeriod;
    }

    public void setPlanPeriod(StorePlanPeriod planPeriod) {
        this.planPeriod = planPeriod;
    }

    public Integer getCodeVersion() {
        return codeVersion;
    }

    public Instant getCodeAcceptedAt() {
        return codeAcceptedAt;
    }

    public Integer getTermsVersion() {
        return termsVersion;
    }

    /** The seller accepted the code of conduct and the seller terms (#107); the history row is the caller's. */
    public void acceptCode(int version, int termsVersion, Instant now) {
        this.codeVersion = version;
        this.termsVersion = termsVersion;
        this.codeAcceptedAt = now;
    }

    public Instant getGuideDismissedAt() {
        return guideDismissedAt;
    }

    /** The seller closed the first-visit guide (#301); the first time counts. */
    public void dismissGuide(Instant now) {
        if (guideDismissedAt == null) {
            guideDismissedAt = now;
        }
    }

    public VideoSharing getVideoSharing() {
        return videoSharing;
    }

    /** The seller's answer about sharing videos (#611); the time is that of the last change. */
    public void answerVideoSharing(VideoSharing answer, Instant now) {
        if (videoSharing != answer) {
            videoSharing = answer;
            videoSharingAt = now;
        }
    }

    public Instant getLegalHoldAt() {
        return legalHoldAt;
    }

    public String getLegalHoldReason() {
        return legalHoldReason;
    }

    /**
     * Legal hold (#138, V56): the store's evidence (declarations and their audit rows) is kept as it is, the
     * retention job does not pseudonymise it. Set by an admin with a reason; never shown to the seller.
     */
    public void placeLegalHold(String reason, Instant now) {
        this.legalHoldReason = reason;
        this.legalHoldAt = now;
    }

    public void releaseLegalHold() {
        this.legalHoldReason = null;
        this.legalHoldAt = null;
    }

    /** Admin decision: the store becomes public. */
    public void approve(Instant now) {
        this.status = StoreStatus.APPROVED;
        this.statusNote = null;
        if (approvedAt == null) {
            this.approvedAt = now;
        }
    }

    public boolean isOwnedBy(Long userId) {
        return userId != null && userId.equals(owner.getId());
    }

    public User getOwner() {
        return owner;
    }

    public String getSlug() {
        return slug;
    }

    public void setSlug(String slug) {
        this.slug = slug;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public LocalizedText getDescription() {
        return description;
    }

    public void setDescription(LocalizedText description) {
        this.description = description;
    }

    public String getCity() {
        return city;
    }

    public void setCity(String city) {
        this.city = city;
    }

    public String getAddress() {
        return address;
    }

    public void setAddress(String address) {
        this.address = address;
    }

    public String getWhatsapp() {
        return whatsapp;
    }

    public void setWhatsapp(String whatsapp) {
        this.whatsapp = whatsapp;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getSocial() {
        return social;
    }

    public void setSocial(String social) {
        this.social = social;
    }

    public String getInstagram() {
        return instagram;
    }

    /** A bare handle (see {@link InstagramHandle#parse}) or null. */
    public void setInstagram(String instagram) {
        this.instagram = instagram;
    }

    public String getOpeningHours() {
        return openingHours;
    }

    public void setOpeningHours(String openingHours) {
        this.openingHours = openingHours;
    }

    /** The services in a fixed order (#174). */
    public List<StoreServiceKind> getServices() {
        List<StoreServiceKind> services = new ArrayList<>();
        if (serviceResize) {
            services.add(StoreServiceKind.RESIZE);
        }
        if (serviceEngraving) {
            services.add(StoreServiceKind.ENGRAVING);
        }
        if (serviceGiftWrap) {
            services.add(StoreServiceKind.GIFT_WRAP);
        }
        if (serviceDelivery) {
            services.add(StoreServiceKind.DELIVERY);
        }
        if (serviceReturns) {
            services.add(StoreServiceKind.RETURNS);
        }
        return services;
    }

    public void setServices(Collection<StoreServiceKind> services) {
        this.serviceResize = services.contains(StoreServiceKind.RESIZE);
        this.serviceEngraving = services.contains(StoreServiceKind.ENGRAVING);
        this.serviceGiftWrap = services.contains(StoreServiceKind.GIFT_WRAP);
        this.serviceDelivery = services.contains(StoreServiceKind.DELIVERY);
        this.serviceReturns = services.contains(StoreServiceKind.RETURNS);
    }

    public String getReturnPolicy() {
        return returnPolicy;
    }

    public Boolean getMadeToOrder() {
        return madeToOrder;
    }

    public Integer getMadeToOrderDays() {
        return madeToOrderDays;
    }

    /**
     * Made to order as the store declares it (#108): null clears the answer; the days are kept only with
     * {@code true}, so the stored answer is always consistent.
     */
    public void declareMadeToOrder(Boolean offered, Integer days) {
        this.madeToOrder = offered;
        this.madeToOrderDays = Boolean.TRUE.equals(offered) ? days : null;
    }

    /** What the store buys from people, in a fixed order (V81). */
    public List<ServiceMaterial> getBuys() {
        return materials(buysGold, buysSilver, buysDiamond);
    }

    /** Whose jewelry the store repairs, in a fixed order (V81). */
    public List<ServiceMaterial> getRepairs() {
        return materials(repairsGold, repairsSilver, repairsDiamond);
    }

    /** What the store makes to order, in a fixed order (V83). */
    public List<ServiceMaterial> getMakes() {
        return materials(makesGold, makesSilver, makesDiamond);
    }

    private static List<ServiceMaterial> materials(boolean gold, boolean silver, boolean diamond) {
        List<ServiceMaterial> materials = new ArrayList<>();
        if (gold) {
            materials.add(ServiceMaterial.GOLD);
        }
        if (silver) {
            materials.add(ServiceMaterial.SILVER);
        }
        if (diamond) {
            materials.add(ServiceMaterial.DIAMOND);
        }
        return materials;
    }

    public String getRepairContactName() {
        return repairContactName;
    }

    public String getRepairContactPhone() {
        return repairContactPhone;
    }

    /**
     * What the store buys, repairs (V81) and makes to order (V83). The contact, a person's name and number, is kept
     * only while the store repairs or makes something.
     *
     * @param contactPhone E.164 or null
     */
    public void declareJewelerServices(Collection<ServiceMaterial> buys, Collection<ServiceMaterial> repairs,
            Collection<ServiceMaterial> makes, String contactName, String contactPhone) {
        this.buysGold = buys.contains(ServiceMaterial.GOLD);
        this.buysSilver = buys.contains(ServiceMaterial.SILVER);
        this.buysDiamond = buys.contains(ServiceMaterial.DIAMOND);
        this.repairsGold = repairs.contains(ServiceMaterial.GOLD);
        this.repairsSilver = repairs.contains(ServiceMaterial.SILVER);
        this.repairsDiamond = repairs.contains(ServiceMaterial.DIAMOND);
        this.makesGold = makes.contains(ServiceMaterial.GOLD);
        this.makesSilver = makes.contains(ServiceMaterial.SILVER);
        this.makesDiamond = makes.contains(ServiceMaterial.DIAMOND);
        boolean hasJeweler = !getRepairs().isEmpty() || !getMakes().isEmpty();
        this.repairContactName = !hasJeweler || contactName == null || contactName.isBlank() ? null
                : contactName.strip();
        this.repairContactPhone = hasJeweler ? contactPhone : null;
    }

    public String getContactName() {
        return contactName;
    }

    public void setContactName(String contactName) {
        this.contactName = contactName == null || contactName.isBlank() ? null : contactName.strip();
    }

    public List<StoreBranch> getBranches() {
        return List.copyOf(branches);
    }

    /** The cities of the branches other than the store's own city, each once. */
    public List<String> getBranchCities() {
        return branches.stream().map(StoreBranch::city).filter(c -> !c.equals(city)).distinct().toList();
    }

    /**
     * Replaces the whole list; the same list is left alone, so saving the rest of the profile rewrites nothing.
     *
     * @return whether it changed: Hibernate updates the store's own row only for its columns
     */
    public boolean setBranches(List<StoreBranch> branches) {
        if (List.copyOf(this.branches).equals(branches)) {
            return false;
        }
        this.branches.clear();
        this.branches.addAll(branches);
        return true;
    }

    public void setReturnPolicy(String returnPolicy) {
        this.returnPolicy = returnPolicy == null || returnPolicy.isBlank() ? null : returnPolicy.strip();
    }

    public boolean isSplitLaborMarkup() {
        return splitLaborMarkup;
    }

    public void setSplitLaborMarkup(boolean splitLaborMarkup) {
        this.splitLaborMarkup = splitLaborMarkup;
    }

    public BigDecimal getLatitude() {
        return latitude;
    }

    public BigDecimal getLongitude() {
        return longitude;
    }

    /**
     * Both or neither (CHECK {@code stores_geo_pair}), within -90..90 and -180..180 (CHECK
     * {@code stores_latitude}, {@code stores_longitude}). Brought to the column scale through
     * {@link Decimals#coordinate}: {@code 40.4} is stored as {@code 40.400000}, and more than six
     * decimals throws {@link ArithmeticException} instead of being rounded by PostgreSQL (#126).
     */
    public void setGeo(BigDecimal latitude, BigDecimal longitude) {
        if ((latitude == null) != (longitude == null)) {
            throw new IllegalArgumentException("Latitude and longitude are set together");
        }
        BigDecimal lat = Decimals.coordinate(latitude);
        BigDecimal lon = Decimals.coordinate(longitude);
        if (lat != null && (lat.abs().compareTo(MAX_LATITUDE) > 0 || lon.abs().compareTo(MAX_LONGITUDE) > 0)) {
            throw new IllegalArgumentException("Coordinates out of range: " + lat + ", " + lon);
        }
        this.latitude = lat;
        this.longitude = lon;
    }

    public String getLogoKey() {
        return logoKey;
    }

    public void setLogoKey(String logoKey) {
        this.logoKey = logoKey;
    }

    public LegalType getLegalType() {
        return legalType;
    }

    public void setLegalType(LegalType legalType) {
        this.legalType = legalType;
    }

    public String getTaxId() {
        return taxId;
    }

    /** A new VOEN, or null to remove it (a bijouterie store). The legal form follows the number (#469). */
    public void changeTaxId(String taxId, Instant now) {
        // Two changes before an admin looks: the number to compare with is still the first one.
        if (taxIdChangedAt == null || taxIdCheckedAt != null) {
            this.taxIdBefore = this.taxId;
        }
        this.taxIdCheckedAt = null;
        this.taxId = taxId;
        this.taxIdChangedAt = now;
        if (taxId != null) {
            this.legalType = TaxId.legalType(taxId);
        }
    }

    /** When the seller last added, changed or removed the VOEN; null: still the one of the application. */
    public Instant getTaxIdChangedAt() {
        return taxIdChangedAt;
    }

    /** The seller changed the VOEN and no admin has confirmed the new one (#478). */
    public boolean needsTaxIdCheck() {
        return taxId != null && taxIdChangedAt != null && taxIdCheckedAt == null;
    }

    public void confirmTaxId(Instant now) {
        this.taxIdCheckedAt = now;
    }

    public String getTaxIdBefore() {
        return taxIdBefore;
    }

    public String getLegalName() {
        return legalName;
    }

    /** Stripped; empty clears it. */
    public void setLegalName(String legalName) {
        String value = legalName == null ? null : legalName.strip();
        this.legalName = value == null || value.isEmpty() ? null : value;
    }

    /** Visible to everyone: only APPROVED stores are public. */
    public boolean isPublic() {
        return status == StoreStatus.APPROVED;
    }

    @PostLoad
    void rememberVisibility() {
        publicWhenLoaded = isPublic();
    }

    /** Whether it was public when loaded (false for a store created in this transaction). */
    public boolean wasPublicWhenLoaded() {
        return publicWhenLoaded;
    }

    public StoreStatus getStatus() {
        return status;
    }

    public void setStatus(StoreStatus status) {
        this.status = status;
    }

    public String getStatusNote() {
        return statusNote;
    }

    /** What the seller may read: the reason of a reject or block, never {@link #SUSPENSION_NOTE}. */
    public String getSellerStatusNote() {
        return SUSPENSION_NOTE.equals(statusNote) ? null : statusNote;
    }

    public void setStatusNote(String statusNote) {
        this.statusNote = statusNote;
    }

    public CheckStatus getSellerStatus() {
        return sellerStatus;
    }

    public void setSellerStatus(CheckStatus sellerStatus) {
        this.sellerStatus = sellerStatus;
    }

    public CheckStatus getDocumentsStatus() {
        return documentsStatus;
    }

    /** Refused for a FASHION store (#128): it has no documents to check, so it never shows that badge. */
    public void setDocumentsStatus(CheckStatus documentsStatus) {
        if (sellerKind == SellerKind.FASHION && documentsStatus != CheckStatus.NONE) {
            throw new IllegalStateException("A FASHION store has no documents check: store " + getId());
        }
        this.documentsStatus = documentsStatus;
    }

    public CheckStatus getIdentityStatus() {
        return identityStatus;
    }

    public void setIdentityStatus(CheckStatus identityStatus) {
        this.identityStatus = identityStatus;
    }

    public Instant getApprovedAt() {
        return approvedAt;
    }

    public SellerKind getSellerKind() {
        return sellerKind;
    }

    /**
     * A FASHION store never has a documents check (#128; CHECK {@code stores_fashion_without_documents}):
     * the caller makes sure {@code documentsStatus} is NONE first.
     */
    public void setSellerKind(SellerKind sellerKind) {
        if (sellerKind == SellerKind.FASHION && documentsStatus != CheckStatus.NONE) {
            throw new IllegalStateException("A FASHION store has no documents check, store " + getId() + " has "
                    + documentsStatus);
        }
        this.sellerKind = sellerKind;
    }

    public UUID getIdempotencyKey() {
        return idempotencyKey;
    }

    public void setIdempotencyKey(UUID idempotencyKey) {
        this.idempotencyKey = idempotencyKey;
    }

    public String getShareCode() {
        return shareCode;
    }

    /** A new share link (#100): the old code stops working at once. */
    public void replaceShareCode(String shareCode) {
        if (!ShareCodes.isValid(shareCode)) {
            throw new IllegalArgumentException("Not a share code: " + shareCode);
        }
        this.shareCode = shareCode;
    }

    public String getSearchText() {
        return searchText;
    }
}
