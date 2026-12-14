package az.jeparla.pricealert;

import az.jeparla.auth.UserRepository;
import az.jeparla.common.error.ApiException;
import az.jeparla.notification.UnsubscribeTokens;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.OptionalLong;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * One-click unsubscribe from buyer emails (#365): the link at the end of a price or store email and the
 * {@code List-Unsubscribe} header (RFC 8058, mail apps POST {@code List-Unsubscribe=One-Click}). Works without
 * signing in: the signed token names the user and can only turn their price and store emails off. In-app notices and
 * push stay as they are. Idempotent; a deleted account answers 204 as well, so the answer tells nothing about it.
 */
@RestController
@RequestMapping("/api/v1/email")
@Tag(name = "Email", description = "Unsubscribe from buyer emails without signing in")
public class EmailUnsubscribeController {

    private final UnsubscribeTokens tokens;
    private final UserRepository users;
    private final PriceAlertSettingsRepository settings;

    public EmailUnsubscribeController(UnsubscribeTokens tokens, UserRepository users,
            PriceAlertSettingsRepository settings) {
        this.tokens = tokens;
        this.users = users;
        this.settings = settings;
    }

    @PostMapping("/unsubscribe")
    @Transactional
    @Operation(summary = "Turn price and store emails off with the token of an email link")
    @ApiResponse(responseCode = "204", description = "Turned off (or already off)")
    @ApiResponse(responseCode = "400", description = "unsubscribe.token: not a valid token")
    public ResponseEntity<Void> unsubscribe(@RequestParam("token") String token) {
        OptionalLong userId = tokens.verify(token);
        if (userId.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "unsubscribe.token");
        }
        if (users.existsById(userId.getAsLong())) {
            settings.upsert(userId.getAsLong(), false);
        }
        return ResponseEntity.noContent().build();
    }
}
