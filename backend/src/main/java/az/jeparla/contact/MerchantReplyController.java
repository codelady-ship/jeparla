package az.jeparla.contact;

import az.jeparla.contact.dto.ReplyRequest;
import az.jeparla.contact.dto.StorePromptDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Questions of the own store's buyers and its replies (#361). The store is always the signed-in seller's. */
@RestController
@RequestMapping("/api/v1/merchant/contact-prompts")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: WhatsApp questions", description = "What buyers choose and the store's replies (MERCHANT)")
public class MerchantReplyController {

    private final StoreReplyService replies;

    public MerchantReplyController(StoreReplyService replies) {
        this.replies = replies;
    }

    @GetMapping
    @Operation(summary = "Questions with the answers sent to the own store in the last 30 days, the most asked first")
    public List<StorePromptDto> list() {
        return replies.list();
    }

    @PutMapping("/{id}/reply")
    @Operation(summary = "Save the own reply to a question", description = "An empty one brings the suggestion back.")
    public ResponseEntity<Void> save(@PathVariable long id, @Valid @RequestBody ReplyRequest request) {
        replies.save(id, request.reply());
        return ResponseEntity.noContent().build();
    }
}
