package az.jeparla.auth;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.AccountToken.Purpose;
import az.jeparla.auth.dto.ChangePasswordRequest;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.notification.NotificationService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.LockModeType;
import java.time.Clock;
import java.time.Duration;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The signed-in user changes their own password (#491). Only the hash is stored, so nobody, an admin included, can
 * read a password. As after a reset, every session and every open reset link of the account ends. An account with an
 * email gets a notice (#493): whoever changed the password with an open session, its owner hears of it.
 */
@Service
public class PasswordChangeService {

    /** A notice that could not be sent for days says nothing new. */
    private static final Duration NOTICE_TTL = Duration.ofDays(3);

    private final UserRepository users;
    private final AccountTokenService tokens;
    private final RefreshTokenService refreshTokens;
    private final PasswordEncoder passwordEncoder;
    private final RateLimitService rateLimits;
    private final AuditService audit;
    private final EntityManager entityManager;
    private final NotificationService notifications;
    private final Clock clock;

    public PasswordChangeService(UserRepository users, AccountTokenService tokens, RefreshTokenService refreshTokens,
            PasswordEncoder passwordEncoder, RateLimitService rateLimits, AuditService audit,
            EntityManager entityManager, NotificationService notifications, Clock clock) {
        this.users = users;
        this.tokens = tokens;
        this.refreshTokens = refreshTokens;
        this.passwordEncoder = passwordEncoder;
        this.rateLimits = rateLimits;
        this.audit = audit;
        this.entityManager = entityManager;
        this.notifications = notifications;
        this.clock = clock;
    }

    /**
     * The account is locked and read again after the slow password work: a block, a reset or another change committed
     * meanwhile wins.
     *
     * @throws ApiException 400 {@code auth.wrong_password} or {@code auth.same_password}, 403 {@code auth.account_blocked}
     */
    @Transactional
    public void change(long userId, ChangePasswordRequest request) {
        rateLimits.check(RateLimitPolicy.PASSWORD_CHANGE_ACCOUNT, String.valueOf(userId));
        User user = users.findWithRolesById(userId).orElseThrow(PasswordChangeService::noAccount);
        String checkedHash = user.getPasswordHash();
        if (!passwordEncoder.matches(request.currentPassword(), checkedHash)) {
            throw wrongPassword();
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "auth.same_password", "newPassword");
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
        if (user.getEmail() != null) {
            notifications.queueAccountEmail(user, user.getEmail(), "password_changed", locale -> new Object[0],
                    clock.instant().plus(NOTICE_TTL));
        }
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
