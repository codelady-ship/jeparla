package az.jeparla.auth;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.AccountToken.Purpose;
import az.jeparla.auth.dto.ChangePasswordRequest;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.LockModeType;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in user changes their own password (#491). Only the hash is stored, so nobody, an admin included, can
 * read a password. As after a reset, every session and every open reset link of the account ends.
 */
@Service
public class PasswordChangeService {

    private final UserRepository users;
    private final AccountTokenService tokens;
    private final RefreshTokenService refreshTokens;
    private final PasswordEncoder passwordEncoder;
    private final RateLimitService rateLimits;
    private final AuditService audit;
    private final EntityManager entityManager;

    public PasswordChangeService(UserRepository users, AccountTokenService tokens, RefreshTokenService refreshTokens,
            PasswordEncoder passwordEncoder, RateLimitService rateLimits, AuditService audit,
            EntityManager entityManager) {
        this.users = users;
        this.tokens = tokens;
        this.refreshTokens = refreshTokens;
        this.passwordEncoder = passwordEncoder;
        this.rateLimits = rateLimits;
        this.audit = audit;
        this.entityManager = entityManager;
    }

    /**
     * The account is locked and read again after the slow password work: a block, a reset or another change committed
     * meanwhile wins.
     *
     * @throws ApiException 400 {@code auth.wrong_password}, 403 {@code auth.account_blocked}
     */
    @Transactional
    public void change(long userId, ChangePasswordRequest request) {
        rateLimits.check(RateLimitPolicy.PASSWORD_CHANGE_ACCOUNT, String.valueOf(userId));
        User user = users.findWithRolesById(userId).orElseThrow(PasswordChangeService::noAccount);
        String checkedHash = user.getPasswordHash();
        if (!passwordEncoder.matches(request.currentPassword(), checkedHash)) {
            throw wrongPassword();
        }
        String newHash = passwordEncoder.encode(request.newPassword());
        try {
            entityManager.refresh(user, LockModeType.PESSIMISTIC_WRITE);
        } catch (EntityNotFoundException e) {
            throw noAccount();
        }
        if (!checkedHash.equals(user.getPasswordHash())) {
            throw wrongPassword();
        }
        if (user.getStatus() == UserStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "auth.account_blocked");
        }
        user.setPasswordHash(newHash);
        audit.recordAs(user, "PASSWORD_RESET", AuditTargetType.USER, userId, user.getDisplayName(), null,
                "{\"via\":\"account\"}");
        // Bulk updates last: they flush the changes above and detach the entities.
        tokens.useAllOf(userId, Purpose.PASSWORD_RESET);
        refreshTokens.revokeAllOf(userId);
    }

    private static ApiException noAccount() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "auth.invalid_token");
    }

    private static ApiException wrongPassword() {
        return new ApiException(HttpStatus.BAD_REQUEST, "auth.wrong_password", "currentPassword");
    }
}
