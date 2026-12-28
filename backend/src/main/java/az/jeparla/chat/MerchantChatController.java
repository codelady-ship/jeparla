package az.jeparla.chat;

import az.jeparla.auth.CurrentUser;
import az.jeparla.chat.dto.ChatDto;
import az.jeparla.chat.dto.ChatHistoryDto;
import az.jeparla.chat.dto.ChatSyncDto;
import az.jeparla.chat.dto.ChatSyncRequest;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The product chat of the seller's own store (#632), found by the token. */
@RestController
@RequestMapping("/api/v1/merchant/chat")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: chat", description = "The seller's own product chat, kept from its first message (MERCHANT)")
public class MerchantChatController {

    private final MerchantChatService chat;
    private final RateLimitService rateLimits;

    public MerchantChatController(MerchantChatService chat, RateLimitService rateLimits) {
        this.chat = chat;
        this.rateLimits = rateLimits;
    }

    @GetMapping
    @Operation(summary = "The own chat: the last day on which the seller wrote, and where it stopped")
    public ChatDto open() {
        return chat.open();
    }

    @GetMapping("/messages")
    @Operation(summary = "Earlier messages of the own chat, before the message {before}",
            description = "404 when that message is not in the seller's own chat.")
    public ChatHistoryDto before(@RequestParam long before) {
        return chat.before(before);
    }

    @PostMapping("/sync")
    @Operation(summary = "Add new messages and save where the chat stands",
            description = "At most 50 messages; one that is kept already is skipped, so a repeat is safe. stored=false: "
                    + "another device saved since baseVersion, read the chat again. 403 for the chat of another store.")
    public ChatSyncDto sync(@Valid @RequestBody ChatSyncRequest request) {
        rateLimits.check(RateLimitPolicy.CHAT_SYNC_ACCOUNT, "user:" + CurrentUser.id());
        return chat.sync(request);
    }
}
