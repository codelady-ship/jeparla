package az.jeparla.push;

import az.jeparla.push.dto.PushKeyDto;
import az.jeparla.push.dto.PushSubscriptionRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Browser push of the signed-in user (#365): the VAPID key and the subscriptions of their browsers. */
@RestController
@RequestMapping("/api/v1/push")
@PreAuthorize("hasRole('USER')")
@Tag(name = "Push", description = "Browser push subscriptions of the signed-in user")
public class PushController {

    private final PushService push;

    public PushController(PushService push) {
        this.push = push;
    }

    @GetMapping("/key")
    @Operation(summary = "Whether push is on and the VAPID public key to subscribe with")
    public PushKeyDto key() {
        return push.key();
    }

    @GetMapping("/subscriptions")
    @Operation(summary = "Whether this browser's endpoint is subscribed for me")
    public Map<String, Boolean> subscribed(@RequestParam("endpoint") String endpoint) {
        return Map.of("subscribed", push.subscribed(endpoint));
    }

    @PutMapping("/subscriptions")
    @Operation(summary = "Subscribe this browser to my buyer notices",
            description = "Price drops, reached price targets and store news are then also sent here.")
    @ApiResponse(responseCode = "204", description = "Subscribed")
    @ApiResponse(responseCode = "400", description = "push.endpoint (not a known push service) or push.keys")
    @ApiResponse(responseCode = "409", description = "push.disabled (no VAPID keys) or push.limit ("
            + PushService.MAX_SUBSCRIPTIONS + " browsers)")
    public ResponseEntity<Void> subscribe(@Valid @RequestBody PushSubscriptionRequest request) {
        push.subscribe(request);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/subscriptions")
    @Operation(summary = "Unsubscribe this browser (idempotent)")
    @ApiResponse(responseCode = "204", description = "Removed, or there was none")
    public ResponseEntity<Void> unsubscribe(@RequestParam("endpoint") String endpoint) {
        push.unsubscribe(endpoint);
        return ResponseEntity.noContent().build();
    }
}
