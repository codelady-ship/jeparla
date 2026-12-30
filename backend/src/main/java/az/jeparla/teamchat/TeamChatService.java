package az.jeparla.teamchat;

import az.jeparla.auth.CurrentUser;
import az.jeparla.auth.PhoneNumbers;
import az.jeparla.auth.RoleName;
import az.jeparla.common.error.ApiException;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.notification.AdminNotices;
import az.jeparla.store.StoreRepository;
import az.jeparla.teamchat.TeamChatStore.Chat;
import az.jeparla.teamchat.dto.AdminTeamChatDto;
import az.jeparla.teamchat.dto.TeamChatDto;
import az.jeparla.teamchat.dto.TeamChatStartDto;
import az.jeparla.teamchat.dto.TeamChatStartRequest;
import az.jeparla.teamchat.dto.TeamMessageDto;
import az.jeparla.teamchat.dto.TeamMessageRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The writer's side of the team chat (#641). The conversation is found by the access token, or for a guest by a key of
 * 256 random bits that the site keeps in an HttpOnly cookie; an id from the request is never used. A signed-in writer
 * always gets the account's conversation, also when an old guest key comes along.
 */
@Service
public class TeamChatService {

    static final ZoneId BAKU = ZoneId.of("Asia/Baku");
    static final int LAST_DAY_MAX = 200;
    static final int PAGE = 50;
    /** So long a guest's first message sent again finds the conversation it started. */
    private static final Duration SENT_AGAIN = Duration.ofHours(1);
    private static final int MAX_KEY = 128;
    private static final Pattern FOREIGN_PHONE = Pattern.compile("\\+[1-9]\\d{7,14}");
    private static final Pattern EMAIL = Pattern.compile("[^@\\s]{1,64}@[^@\\s.]+(\\.[^@\\s.]+)+");

    private final TeamChatStore chats;
    private final StoreRepository stores;
    private final AdminNotices notices;
    private final RateLimitService rateLimits;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public TeamChatService(TeamChatStore chats, StoreRepository stores, AdminNotices notices,
            RateLimitService rateLimits, Clock clock) {
        this.chats = chats;
        this.stores = stores;
        this.notices = notices;
        this.rateLimits = rateLimits;
        this.clock = clock;
    }

    /** The last day of the conversation and what was not seen before it; without one, who the writer would be. */
    @Transactional(readOnly = true)
    public TeamChatDto open(String key) {
        TeamChatDto own = own(key).map(this::lastDay).orElseGet(() -> answer(null, List.of(), false));
        Integer guestUnread = account().flatMap(user -> guest(key)).map(chats::unread).orElse(null);
        return new TeamChatDto(own.writer(), own.name(), own.status(), own.messages(), own.hasOlder(), own.unread(),
                guestUnread);
    }

    /** Messages before {@code seq}. */
    @Transactional(readOnly = true)
    public TeamChatDto before(String key, long seq) {
        Chat chat = own(key).orElseThrow(ApiException::notFound);
        return older(chat, chats.before(chat.id(), seq, PAGE));
    }

    /** What is new after {@code seq}. */
    @Transactional(readOnly = true)
    public TeamChatDto after(String key, long seq) {
        Chat chat = own(key).orElseThrow(ApiException::notFound);
        return answer(chat, chats.after(chat.id(), seq, PAGE), false);
    }

    @Transactional(readOnly = true)
    public int unread(String key) {
        return own(key).map(chats::unread).orElse(0);
    }

    @Transactional
    public void read(String key, long seq) {
        own(key).ifPresent(chat -> chats.read(chat.id(), seq));
    }

    /** Writes the message and answers it as it is kept; a guest without a conversation starts one first. */
    @Transactional
    public TeamChatDto write(String key, TeamMessageRequest request) {
        Instant now = clock.instant();
        Optional<Long> user = account();
        Chat chat = user.isPresent() ? chats.lockOfUser(user.get(), now)
                : guest(key).flatMap(found -> chats.lock(found.id())).orElseThrow(
                        () -> new ApiException(HttpStatus.NOT_FOUND, "team_chat.start"));
        rateLimits.check(RateLimitPolicy.TEAM_CHAT_SEND, "chat:" + chat.id());
        add(chat, request, now);
        return lastDay(chats.lock(chat.id()).orElseThrow());
    }

    /**
     * A guest's first message. Sent again because the answer with the key was lost, it goes on with the same conversation
     * under a new key; a text corrected in between is a message of its own.
     */
    @Transactional
    public TeamChatStartDto start(TeamChatStartRequest request) {
        if (account().isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "team_chat.signed_in");
        }
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String key = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant now = clock.instant();
        String name = TeamChatText.clean(request.name()).replaceAll("\\s+", " ");
        String contact = contact(request.contact());
        TeamMessageRequest message = request.message();
        Optional<Long> started = chats.startedWith(message.id(), now.minus(SENT_AGAIN));
        long id;
        if (started.isPresent()) {
            id = started.get();
            chats.startAgain(id, hash(key), name, contact);
            String text = TeamChatText.kept(message.text());
            if (chats.saysOtherwise(id, message.id(), text)) {
                message = new TeamMessageRequest(
                        UUID.nameUUIDFromBytes((message.id() + text).getBytes(StandardCharsets.UTF_8)), message.text(),
                        message.product());
            }
        } else {
            id = chats.addGuest(hash(key), name, contact, now);
        }
        add(chats.lock(id).orElseThrow(), message, now);
        return new TeamChatStartDto(key, lastDay(chats.lock(id).orElseThrow()));
    }

    private void add(Chat chat, TeamMessageRequest request, Instant now) {
        String text = TeamChatText.kept(request.text());
        if (text.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "team_chat.empty", "text");
        }
        if (chats.add(chat.id(), request.id(), TeamChatSender.WRITER, text, request.product(), null, now)) {
            chats.wrote(chat.id(), TeamChatSender.WRITER, now);
            AdminTeamChatDto shown = chats.chat(chat.id()).orElseThrow();
            notices.tellChat(chat.id(), shown.name());
        }
    }

    private TeamChatDto lastDay(Chat chat) {
        List<TeamMessageDto> newest = chats.lastAt(chat.id())
                .map(last -> last.atZone(BAKU).toLocalDate().atStartOfDay(BAKU).toInstant())
                .map(day -> chats.latest(chat, day, LAST_DAY_MAX)).orElse(List.of());
        return older(chat, newest);
    }

    private TeamChatDto older(Chat chat, List<TeamMessageDto> newestFirst) {
        return answer(chat, newestFirst.reversed(), !newestFirst.isEmpty()
                && !chats.before(chat.id(), newestFirst.getLast().seq(), 1).isEmpty());
    }

    private TeamChatDto answer(Chat chat, List<TeamMessageDto> messages, boolean hasOlder) {
        TeamChatWriter writer = CurrentUser.idIfPresent().map(id -> stores.findByOwnerId(id).isPresent()
                ? TeamChatWriter.STORE : TeamChatWriter.CUSTOMER).orElse(TeamChatWriter.GUEST);
        return new TeamChatDto(writer, chat == null ? null : chat.guestName(), chat == null ? null : chat.status(),
                messages, hasOlder, chat == null ? 0 : chats.unread(chat), null);
    }

    private Optional<Chat> own(String key) {
        Optional<Long> user = account();
        return user.isPresent() ? chats.ofUser(user.get()) : guest(key);
    }

    /** The signed-in writer. The team does not write to itself. */
    private static Optional<Long> account() {
        if (CurrentUser.hasRole(RoleName.ADMIN)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "team_chat.admin");
        }
        return CurrentUser.idIfPresent();
    }

    private Optional<Chat> guest(String key) {
        return key == null || key.isBlank() || key.length() > MAX_KEY ? Optional.empty() : chats.ofGuest(hash(key));
    }

    private static String contact(String raw) {
        String typed = TeamChatText.clean(raw);
        if (typed.contains("@")) {
            if (EMAIL.matcher(typed).matches()) {
                return typed;
            }
        } else {
            String phone = PhoneNumbers.normalize(typed);
            String digits = typed.replaceAll("[\\s()-]", "");
            if (phone != null || FOREIGN_PHONE.matcher(digits).matches()) {
                return phone != null ? phone : digits;
            }
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "team_chat.contact", "contact");
    }

    private static String hash(String key) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(key.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }
}
