package az.jeparla.teamchat;

import az.jeparla.admin.AuditDetails;
import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.auth.CurrentUser;
import az.jeparla.auth.UserRepository;
import az.jeparla.common.dto.PageDto;
import az.jeparla.common.error.ApiException;
import az.jeparla.notification.NotificationKind;
import az.jeparla.notification.NotificationService;
import az.jeparla.teamchat.TeamChatStore.Chat;
import az.jeparla.teamchat.dto.AdminTeamChatDetailDto;
import az.jeparla.teamchat.dto.AdminTeamChatDto;
import az.jeparla.teamchat.dto.AdminTeamChatListDto;
import az.jeparla.teamchat.dto.TeamMessageDto;
import az.jeparla.teamchat.dto.TeamMessageRequest;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.function.Function;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The team's side of the conversations (#641). Reading and every change is audited, never with a text in the log. */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class AdminTeamChatService {

    static final int MESSAGES = 200;
    private static final int MAX_QUERY = 100;

    private final TeamChatStore chats;
    private final NotificationService notifications;
    private final UserRepository users;
    private final AuditService audit;
    private final Clock clock;

    public AdminTeamChatService(TeamChatStore chats, NotificationService notifications, UserRepository users,
            AuditService audit, Clock clock) {
        this.chats = chats;
        this.notifications = notifications;
        this.users = users;
        this.audit = audit;
        this.clock = clock;
    }

    /**
     * Without the texts. A search looks into them and its answer tells who wrote the word, so it is audited, never with
     * the word.
     *
     * @param stores true only stores, false only customers and guests, null all
     */
    @Transactional
    public AdminTeamChatListDto list(Boolean stores, String q, int page, int size) {
        PageRequest request = page(page, size);
        String text = q == null ? "" : q.strip();
        if (text.length() > MAX_QUERY) {
            text = text.substring(0, MAX_QUERY);
        }
        if (!text.isEmpty()) {
            audit.record("TEAM_CHAT_SEARCHED", AuditTargetType.TEAM_CHAT, null, null, null,
                    AuditDetails.of("page", page));
        }
        return new AdminTeamChatListDto(chats.waiting(), PageDto.of(new PageImpl<>(
                chats.chats(stores, text, size, request.getOffset()), request, chats.count(stores, text)),
                Function.identity()));
    }

    @Transactional
    public AdminTeamChatDetailDto open(long id, int page) {
        PageRequest request = page(page, MESSAGES);
        AdminTeamChatDto chat = chats.chat(id).orElseThrow(ApiException::notFound);
        record("TEAM_CHAT_VIEWED", id, AuditDetails.of("page", page));
        return new AdminTeamChatDetailDto(chat, PageDto.of(new PageImpl<>(
                chats.page(id, MESSAGES, request.getOffset()), request, chat.messages()), Function.identity()));
    }

    /** What came after {@code seq}, for a page that stays open; audited when there is something to read. */
    @Transactional
    public List<TeamMessageDto> after(long id, long seq) {
        chats.chat(id).orElseThrow(ApiException::notFound);
        List<TeamMessageDto> found = chats.after(id, seq, MESSAGES);
        if (!found.isEmpty()) {
            record("TEAM_CHAT_VIEWED", id, AuditDetails.of("after", seq));
        }
        return found;
    }

    /** The answer of the team; an account is told in the app, unless an earlier answer still waits to be read. */
    @Transactional
    public AdminTeamChatDto write(long id, TeamMessageRequest request) {
        Chat chat = chats.lock(id).orElseThrow(ApiException::notFound);
        String text = TeamChatText.kept(request.text());
        if (text.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "team_chat.empty", "text");
        }
        Instant now = clock.instant();
        boolean told = chats.unread(chat) > 0;
        if (chats.add(id, request.id(), TeamChatSender.TEAM, text, request.product(), CurrentUser.id(), now)) {
            chats.wrote(id, TeamChatSender.TEAM, now);
            record("TEAM_CHAT_ANSWERED", id, null);
            AdminTeamChatDto shown = chats.chat(id).orElseThrow();
            if (chat.userId() != null && !told) {
                users.findById(chat.userId()).ifPresent(user -> notifications.notify(user,
                        NotificationKind.TEAM_CHAT_ANSWERED, locale -> new Object[0], null,
                        shown.writer() == TeamChatWriter.STORE ? "/merchant/jeparla" : "/contact/chat", false));
            }
        }
        return chats.chat(id).orElseThrow();
    }

    @Transactional
    public AdminTeamChatDto setOpen(long id, boolean open) {
        Chat chat = chats.lock(id).orElseThrow(ApiException::notFound);
        TeamChatStatus status = open ? TeamChatStatus.OPEN : TeamChatStatus.CLOSED;
        if (chat.status() != status) {
            chats.setStatus(id, status);
            record(open ? "TEAM_CHAT_REOPENED" : "TEAM_CHAT_CLOSED", id, null);
        }
        return chats.chat(id).orElseThrow();
    }

    /** For good, when the writer asks for it (privacy policy). */
    @Transactional
    public void delete(long id) {
        chats.lock(id).orElseThrow(ApiException::notFound);
        chats.delete(id);
        record("TEAM_CHAT_DELETED", id, null);
    }

    /** By number only: the log outlives the conversation, a guest's name does not belong into it. */
    private void record(String action, long id, String details) {
        audit.record(action, AuditTargetType.TEAM_CHAT, id, "#" + id, null, details);
    }

    private static PageRequest page(int page, int size) {
        if (page < 0 || size < 1 || size > MESSAGES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "admin.page");
        }
        return PageRequest.of(page, size);
    }
}
