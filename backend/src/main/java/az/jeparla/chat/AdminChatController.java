package az.jeparla.chat;

import az.jeparla.chat.dto.AdminChatDetailDto;
import az.jeparla.chat.dto.AdminChatDto;
import az.jeparla.chat.dto.AdminSellerWithoutStoreDto;
import az.jeparla.common.dto.PageDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Who wrote in the product chat and what (#632). ADMIN only, nothing can be changed. */
@RestController
@RequestMapping("/api/v1/admin/chats")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: chats", description = "The sellers' product chats, read only (ADMIN)")
public class AdminChatController {

    private final AdminChatService chats;

    public AdminChatController(AdminChatService chats) {
        this.chats = chats;
    }

    @GetMapping
    @Operation(summary = "Stores that wrote, the last one first; q searches the store, the seller and their texts")
    public PageDto<AdminChatDto> list(@RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return chats.list(q, page, size);
    }

    @GetMapping("/without-store")
    @Operation(summary = "Seller accounts that have not opened a store, the newest first")
    public PageDto<AdminSellerWithoutStoreDto> withoutStore(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return chats.withoutStore(page, size);
    }

    @GetMapping("/{storeId}")
    @Operation(summary = "One chat from its first message, 200 messages a page. Audited.")
    public AdminChatDetailDto open(@PathVariable long storeId, @RequestParam(defaultValue = "0") int page) {
        return chats.open(storeId, page);
    }
}
