package az.jeparla.chat;

import az.jeparla.auth.CurrentUser;
import az.jeparla.chat.dto.ChatDto;
import az.jeparla.chat.dto.ChatHistoryDto;
import az.jeparla.chat.dto.ChatMessageDto;
import az.jeparla.chat.dto.ChatSyncDto;
import az.jeparla.chat.dto.ChatSyncRequest;
import az.jeparla.common.error.ApiException;
import az.jeparla.notification.AdminNotices;
import az.jeparla.notification.NotificationKind;
import az.jeparla.store.Store;
import az.jeparla.store.StoreRepository;
import az.jeparla.store.StoreStatus;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The seller's own product chat (#632). The store is found by the token, never by the request. Messages are only
 * added. The state has a version: a save based on an older one than another device wrote is not taken, the browser
 * merges and saves again, so no product is lost without a word.
 */
@Service
@PreAuthorize("hasRole('MERCHANT')")
public class MerchantChatService {

    static final ZoneId BAKU = ZoneId.of("Asia/Baku");
    /** Messages shown at once when the chat opens. */
    static final int LAST_DAY_MAX = 200;
    static final int OLDER_PAGE = 50;
    /** A script cannot fill the database: far more than a seller writes in a day. */
    static final int DAILY_MESSAGES = 3_000;

    private final StoreRepository stores;
    private final ChatStore chats;
    private final AdminNotices adminNotices;
    private final Clock clock;

    public MerchantChatService(StoreRepository stores, ChatStore chats,
            AdminNotices adminNotices, Clock clock) {
        this.adminNotices = adminNotices;
        this.stores = stores;
        this.chats = chats;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ChatDto open() {
        long storeId = own().getId();
        Optional<ChatStore.Saved> saved = chats.saved(storeId);
        ChatHistoryDto lastDay = chats.lastWritten(storeId)
                .map(last -> last.atZone(BAKU).toLocalDate().atStartOfDay(BAKU).toInstant())
                .map(day -> history(storeId, chats.since(storeId, day, LAST_DAY_MAX)))
                .orElse(new ChatHistoryDto(List.of(), false));
        return new ChatDto(saved.map(ChatStore.Saved::version).orElse(0L),
                saved.map(ChatStore.Saved::state).orElse(null), lastDay.messages(), lastDay.hasOlder());
    }

    /** Messages before {@code seq}; 404 when that message is not in the seller's own chat. */
    @Transactional(readOnly = true)
    public ChatHistoryDto before(long seq) {
        long storeId = own().getId();
        if (!chats.has(storeId, seq)) {
            throw ApiException.notFound();
        }
        return history(storeId, chats.before(storeId, seq, OLDER_PAGE));
    }

    @Transactional
    public ChatSyncDto sync(ChatSyncRequest request) {
        Store store = own();
        if (!store.getId().equals(request.storeId())) {
            // A browser that still holds the chat of the account that was signed in before.
            throw new AccessDeniedException("The chat of another store");
        }
        if (store.getStatus() == StoreStatus.BLOCKED) {
            throw new ApiException(HttpStatus.FORBIDDEN, "merchant.store_blocked");
        }
        long storeId = store.getId();
        String state = ChatContent.state(request.state());
        String stop = ChatContent.stop(request.stop());
        ChatStore.Saved saved = chats.lock(storeId);
        Instant now = clock.instant();
        if (!request.messages().isEmpty() && chats.receivedSince(storeId, now.minus(Duration.ofDays(1)))
                + request.messages().size() > DAILY_MESSAGES) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "chat.daily_limit");
        }
        if (request.messages().stream().anyMatch(message -> message.from() == ChatSender.SELLER)
                && !chats.sellerWrote(storeId)) {
            adminNotices.tell(NotificationKind.ADMIN_CHAT_WRITTEN, storeId, store.getName());
        }
        for (ChatSyncRequest.Message message : request.messages()) {
            if (!ChatContent.inRange(message.at())) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "chat.message");
            }
            chats.add(storeId, message.id(), message.from(), ChatContent.message(message.from(), message.content()),
                    ChatContent.sentCount(message.content()), message.at().isAfter(now) ? now : message.at());
        }
        if (state == null) {
            return new ChatSyncDto(saved.version(), true);
        }
        if (saved.version() != request.baseVersion() && !request.device().equals(saved.device())) {
            return new ChatSyncDto(saved.version(), false);
        }
        return new ChatSyncDto(chats.save(storeId, request.device(), state, stop,
                stop == null ? 0 : ChatContent.unfinished(request.stop()), now), true);
    }

    private ChatHistoryDto history(long storeId, List<ChatMessageDto> newestFirst) {
        return new ChatHistoryDto(newestFirst.reversed(), !newestFirst.isEmpty()
                && !chats.before(storeId, newestFirst.getLast().seq(), 1).isEmpty());
    }

    private Store own() {
        return stores.findByOwnerId(CurrentUser.id())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "merchant.no_store"));
    }
}
