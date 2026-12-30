package az.jeparla.promo;

import az.jeparla.auth.CurrentUser;
import az.jeparla.auth.PhoneNumbers;
import az.jeparla.common.error.ApiException;
import az.jeparla.promo.PromoStore.Code;
import az.jeparla.promo.PromoStore.Use;
import az.jeparla.promo.dto.MyPromoDto;
import az.jeparla.promo.dto.PromoCodeRequest;
import az.jeparla.promo.dto.PromoStoreDto;
import az.jeparla.promo.dto.PromoUseDto;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import java.time.Clock;
import java.util.List;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The customer's side: one code per account and phone number, and "I used it" for one store. */
@Service
public class PromoService {

    private static final int ATTEMPTS = 5;

    private final PromoStore promo;
    private final PromoPhoneTraces traces;
    private final StoreRepository stores;
    private final Clock clock;

    public PromoService(PromoStore promo, PromoPhoneTraces traces, StoreRepository stores, Clock clock) {
        this.promo = promo;
        this.traces = traces;
        this.stores = stores;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<PromoStoreDto> openStores() {
        return promo.openStores();
    }

    @PreAuthorize("hasRole('USER')")
    @Transactional(readOnly = true)
    public MyPromoDto mine() {
        return view(promo.codeOf(CurrentUser.id()));
    }

    /** The account's code; asking again gives the same one. */
    @PreAuthorize("hasRole('USER')")
    @Transactional
    public MyPromoDto create(PromoCodeRequest request) {
        long userId = CurrentUser.id();
        Optional<Code> existing = promo.codeOf(userId);
        if (existing.isPresent()) {
            return view(existing);
        }
        String phone = PhoneNumbers.normalize(request.phone());
        if (phone == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "promo.phone");
        }
        for (int i = 0; i < ATTEMPTS; i++) {
            promo.insertCode(PromoCodeText.customer(), userId, request.name().strip(), phone);
            Optional<Code> code = promo.codeOf(userId);
            if (code.isPresent()) {
                // Read after the insert: it waits for an account with this number that is being deleted right now.
                if (traces.used(phone)) {
                    throw new ApiException(HttpStatus.CONFLICT, "promo.phone_used");
                }
                return view(code);
            }
            if (promo.phoneTaken(phone)) {
                throw new ApiException(HttpStatus.CONFLICT, "promo.phone_used");
            }
        }
        throw new IllegalStateException("No free promo code");
    }

    /** "I used it": final. When the store entered the code first, only that store can be confirmed. */
    @PreAuthorize("hasRole('USER')")
    @Transactional
    public MyPromoDto confirm(long storeId) {
        long userId = CurrentUser.id();
        Code code = promo.lockCodeOf(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "promo.no_code"));
        Optional<Use> use = promo.useOf(code.id());
        if (use.isPresent()) {
            if (use.get().storeId() != storeId) {
                throw new ApiException(HttpStatus.CONFLICT, "promo.other_store");
            }
            if (use.get().customerConfirmedAt() == null) {
                promo.confirmByCustomer(use.get().id(), clock.instant());
            }
            return view(Optional.of(code));
        }
        PromoStoreDto store = promo.openStores().stream().filter(s -> s.id() == storeId).findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "promo.store_closed"));
        if (stores.findByOwnerId(userId).map(Store::getId).filter(id -> id == storeId).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "promo.own_store");
        }
        promo.insertUse(code, storeId, store.percent(), null, null, clock.instant());
        return view(Optional.of(code));
    }

    private MyPromoDto view(Optional<Code> code) {
        PromoUseDto use = code.flatMap(c -> promo.useOf(c.id())).map(u -> new PromoUseDto(u.storeId(), u.storeName(),
                u.storeSlug(), u.percent(), u.customerConfirmedAt(), u.storeConfirmedAt())).orElse(null);
        return new MyPromoDto(code.map(Code::code).orElse(null), use, use == null ? promo.openStores() : List.of());
    }
}
