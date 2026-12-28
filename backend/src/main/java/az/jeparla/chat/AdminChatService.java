package az.jeparla.chat;

import az.jeparla.admin.AuditDetails;
import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.chat.dto.AdminChatDetailDto;
import az.jeparla.chat.dto.AdminChatDto;
import az.jeparla.chat.dto.AdminSellerWithoutStoreDto;
import az.jeparla.chat.dto.ChatMessageDto;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.merchant.StoreUploads;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

/** The chats of all stores for the Jeparla team (#632). Read only; every opened page of a chat is audited. */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminChatService {

    /** Messages on one page of a chat. */
    static final int MESSAGES = 200;
    private static final int MAX_QUERY = 100;

    private final ChatStore chats;
    private final StoreUploads uploads;
    private final AuditService audit;

    public AdminChatService(ChatStore chats, StoreUploads uploads, AuditService audit) {
        this.chats = chats;
        this.uploads = uploads;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public PageDto<AdminChatDto> list(String q, int page, int size) {
        PageRequest request = page(page, size);
        String text = q == null ? "" : q.strip();
        if (text.length() > MAX_QUERY) {
            text = text.substring(0, MAX_QUERY);
        }
        return PageDto.of(new PageImpl<>(chats.chats(text, size, request.getOffset()), request,
                chats.countChats(text)), Function.identity());
    }

    @Transactional(readOnly = true)
    public PageDto<AdminSellerWithoutStoreDto> withoutStore(int page, int size) {
        PageRequest request = page(page, size);
        return PageDto.of(new PageImpl<>(chats.withoutStore(size, request.getOffset()), request,
                chats.countWithoutStore()), Function.identity());
    }

    /** One page of the chat from its first message on; 404 when the store never wrote. */
    @Transactional
    public AdminChatDetailDto open(long storeId, int page) {
        PageRequest request = page(page, MESSAGES);
        AdminChatDto chat = chats.chat(storeId).orElseThrow(ApiException::notFound);
        audit.record("CHAT_VIEWED", AuditTargetType.STORE, storeId, chat.storeName(), null,
                AuditDetails.of("page", page));
        List<ChatMessageDto> messages = chats.page(storeId, MESSAGES, request.getOffset());
        return new AdminChatDetailDto(chat,
                PageDto.of(new PageImpl<>(messages, request, chat.messages()), Function.identity()),
                photos(storeId, messages));
    }

    /**
     * Links by photo key. The state is written by the browser, so its draft ids are only looked up among this store's
     * own drafts.
     */
    private Map<String, String> photos(long storeId, List<ChatMessageDto> messages) {
        JsonNode known = chats.saved(storeId).map(ChatStore.Saved::state).map(state -> state.path("photos"))
                .orElse(null);
        if (known == null) {
            return Map.of();
        }
        Map<String, Long> drafts = new HashMap<>();
        for (ChatMessageDto message : messages) {
            for (JsonNode photo : message.content().path("photos")) {
                String key = photo.asString("");
                long draft = known.path(key).path("draftId").asLong(0);
                if (draft > 0) {
                    drafts.put(key, draft);
                }
            }
        }
        Map<Long, String> urls = uploads.photoUrls(storeId, drafts.values());
        Map<String, String> links = new HashMap<>();
        drafts.forEach((key, draft) -> {
            if (urls.containsKey(draft)) {
                links.put(key, urls.get(draft));
            }
        });
        return links;
    }

    private static PageRequest page(int page, int size) {
        if (page < 0 || size < 1 || size > MESSAGES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.page");
        }
        return PageRequest.of(page, size);
    }
}
