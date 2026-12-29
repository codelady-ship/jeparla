package az.jeparla.auth;

import az.jeparla.admin.ActorRole;
import az.jeparla.admin.AuditService;
import az.jeparla.auth.dto.DeleteAccountRequest;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.promo.PromoPhoneTraces;
import az.jeparla.store.StoreRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.LockModeType;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The user deletes their own account (#249, privacy policy "Your rights", docs/legal/analysis.md section 5).
 *
 * <p>The password is asked again. The account row goes, and with it (ON DELETE CASCADE) favourites, sessions,
 * notifications and the email queue; complaints, audit rows and seller declarations lose the link to the account
 * (ON DELETE SET NULL). The one exception the analysis names: a seller declaration keeps the signer's name and
 * contact ({@code user_label}) as evidence; it is pseudonymised after the retention period (V56, risk 7). A used promo
 * code leaves a keyed hash of its phone number ({@link PromoPhoneTraces}, #441).
 *
 * <p>Refused with 409:
 * <ul>
 *   <li>{@code auth.account_owns_store}: a store owner. The store and its documents are evidence that must stay
 *       (stores.owner_id is ON DELETE RESTRICT); support closes the store first.</li>
 *   <li>{@code auth.account_admin}: an administrator; another admin removes the role first.</li>
 * </ul>
 * A wrong password is 400 {@code auth.wrong_password}; attempts are rate limited per account. A blocked account is
 * 403 {@code auth.account_blocked}: an access token issued before the block is valid until it expires, and deleting
 * the account would remove the block with it (#408).
 */
@Service
public class AccountDeletionService {

    private final UserRepository users;
    private final StoreRepository stores;
    private final PasswordEncoder passwordEncoder;
    private final AuditService audit;
    private final RateLimitService rateLimits;
    private final EntityManager entityManager;
    private final PromoPhoneTraces promoPhones;

    public AccountDeletionService(UserRepository users, StoreRepository stores, PasswordEncoder passwordEncoder,
            AuditService audit, RateLimitService rateLimits, EntityManager entityManager,
            PromoPhoneTraces promoPhones) {
        this.users = users;
        this.stores = stores;
        this.passwordEncoder = passwordEncoder;
        this.audit = audit;
        this.rateLimits = rateLimits;
        this.entityManager = entityManager;
        this.promoPhones = promoPhones;
    }

    /**
     * The account is locked and read again after the slow password check: a block or a password reset committed
     * meanwhile wins. The lock comes before the rows that depend on the account (roles, tokens), as in
     * {@link UserRepository#lockByRefreshToken}.
     */
    @Transactional
    public void delete(long userId, DeleteAccountRequest request) {
        rateLimits.check(RateLimitPolicy.ACCOUNT_DELETE_ACCOUNT, String.valueOf(userId));
        User user = users.findWithRolesById(userId)
                .orElseThrow(AccountDeletionService::noAccount);
        String checkedHash = user.getPasswordHash();
        if (!passwordEncoder.matches(request.password(), checkedHash)) {
            throw wrongPassword();
        }
        try {
            entityManager.refresh(user, LockModeType.PESSIMISTIC_WRITE);
        } catch (EntityNotFoundException e) {
            // Deleted meanwhile, e.g. by a double submit.
            throw noAccount();
        }
        if (!checkedHash.equals(user.getPasswordHash())) {
            throw wrongPassword();
        }
        if (user.getStatus() == UserStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "auth.account_blocked");
        }
        if (user.hasRole(RoleName.ADMIN)) {
            throw new ApiException(HttpStatus.CONFLICT, "auth.account_admin");
        }
        if (stores.findByOwnerId(userId).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "auth.account_owns_store");
        }
        ActorRole role = user.hasRole(RoleName.MERCHANT) ? ActorRole.MERCHANT : ActorRole.USER;
        promoPhones.keepUsedPhoneOf(userId);
        users.delete(user);
        users.flush();
        audit.recordAccountDeletion(userId, role);
    }

    private static ApiException noAccount() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "auth.invalid_token");
    }

    private static ApiException wrongPassword() {
        return new ApiException(HttpStatus.BAD_REQUEST, "auth.wrong_password", "password");
    }
}
