package az.jeparla.promo;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.common.error.ApiException;
import az.jeparla.promo.PromoStore.Code;
import az.jeparla.promo.PromoStore.Settings;
import az.jeparla.promo.PromoStore.Use;
import az.jeparla.promo.dto.MerchantPromoDto;
import az.jeparla.promo.dto.PromoEnterRequest;
import az.jeparla.promo.dto.PromoSettingsRequest;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.time.Clock;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The store's side: its discount, and entering a customer's code. Always the signed-in seller's own store. */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantPromoService {

    static final int LAST_USES = 100;

    private final PromoStore promo;
    private final StoreRepository stores;
    private final AuditService audit;
    private final Clock clock;

    public MerchantPromoService(PromoStore promo, StoreRepository stores, AuditService audit, Clock clock) {
        this.promo = promo;
        this.stores = stores;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public MerchantPromoDto get() {
        return view(own());
    }

    @Transactional
    public MerchantPromoDto save(PromoSettingsRequest request) {
        Store store = ownWritable();
        promo.saveSettings(store.getId(), request.percent(), request.enabled());
        audit.record("PROMO_SETTINGS", AuditTargetType.STORE, store.getId(), store.getName(), null,
                "{\"percent\":" + request.percent() + ",\"enabled\":" + request.enabled() + "}");
        return view(store);
    }

    /** Enters a customer's code once; a second time, in any store, is 409 {@code promo.already_entered}. */
    @Transactional
    public MerchantPromoDto enter(PromoEnterRequest request) {
        Store store = ownWritable();
        Long influencer = null;
        if (request.influencerCode() != null && !request.influencerCode().isBlank()) {
            influencer = promo.activeInfluencer(PromoCodeText.normalize(request.influencerCode()))
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "promo.influencer_unknown"));
        }
        Code code = promo.lockCode(PromoCodeText.normalize(request.code()))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "promo.code_unknown"));
        if (code.userId() == CurrentUser.id()) {
            throw new ApiException(HttpStatus.CONFLICT, "promo.own_store");
        }
        Optional<Use> use = promo.useOf(code.id());
        if (use.isPresent()) {
            if (use.get().storeId() != store.getId() || use.get().storeConfirmedAt() != null) {
                throw new ApiException(HttpStatus.CONFLICT, "promo.already_entered");
            }
            // The customer confirmed first; this also works after the store stopped taking new codes.
            promo.confirmByStore(use.get().id(), influencer, clock.instant());
            return view(store);
        }
        Settings settings = promo.settings(store.getId()).filter(Settings::enabled)
                .filter(s -> store.getStatus() == StoreStatus.APPROVED)
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "promo.not_enabled"));
        promo.insertUse(code, store.getId(), settings.percent(), influencer, clock.instant(), null);
        return view(store);
    }

    private MerchantPromoDto view(Store store) {
        Optional<Settings> settings = promo.settings(store.getId());
        return new MerchantPromoDto(settings.map(Settings::percent).orElse(null),
                settings.map(Settings::enabled).orElse(false), promo.usesOfStore(store.getId(), LAST_USES));
    }

    private Store own() {
        return stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
    }

    private Store ownWritable() {
        Store store = own();
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
        return store;
    }
}
