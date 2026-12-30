package az.jeparla.teamchat;

import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.common.i18n.LocalizedText;
import az.jeparla.teamchat.dto.AdminTeamChatDto;
import az.jeparla.teamchat.dto.TeamMessageDto;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** The SQL of the team chat (#641, V113). Every statement about messages names the conversation. */
@Repository
public class TeamChatStore {

    private static final String CHAT = "SELECT id, user_id, guest_name, status, writer_read, waiting FROM team_chats ";

    private static final String MESSAGE = """
            SELECT m.id, m.client_id, m.sender, m.text, m.created_at, p.slug, p.name_az, p.name_en, p.name_ru
            FROM team_messages m LEFT JOIN products p ON p.id = m.product_id
            """;

    private static final String ADMIN = """
            SELECT c.id, c.status, c.waiting, c.last_at, s.id AS store_id,
                   CASE WHEN c.user_id IS NULL THEN 'GUEST' WHEN s.id IS NOT NULL THEN 'STORE' ELSE 'CUSTOMER' END
                       AS writer,
                   coalesce(s.name, u.display_name, c.guest_name) AS name,
                   coalesce(s.whatsapp, u.phone, u.email, c.guest_contact) AS contact,
                   l.sender AS last_from,
                   (SELECT count(*) FROM team_messages n WHERE n.chat_id = c.id) AS messages
            """;

    private static final String CHATS = """
            FROM team_chats c
            LEFT JOIN users u ON u.id = c.user_id
            LEFT JOIN stores s ON s.owner_id = c.user_id
            """;

    private static final String LAST = """
            JOIN LATERAL (SELECT t.sender FROM team_messages t WHERE t.chat_id = c.id
                          ORDER BY t.id DESC LIMIT 1) l ON TRUE
            """;

    /** {@code stores}: true only stores, false only customers and guests, null all; {@code q ''} finds all. */
    private static final String FOUND = """
            WHERE (?::boolean IS NULL OR (s.id IS NOT NULL) = ?::boolean)
              AND (? = '' OR strpos(lower(coalesce(s.name, u.display_name, c.guest_name)), lower(?)) > 0
                   OR EXISTS (SELECT 1 FROM team_messages t WHERE t.chat_id = c.id
                              AND strpos(lower(t.text), lower(?)) > 0))
            """;

    private final JdbcTemplate jdbc;

    public TeamChatStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Chat(long id, Long userId, String guestName, TeamChatStatus status, long writerRead,
            boolean waiting) {
    }

    public Optional<Chat> ofUser(long userId) {
        return jdbc.query(CHAT + "WHERE user_id = ?", TeamChatStore::chat, userId).stream().findFirst();
    }

    public Optional<Chat> ofGuest(String hash) {
        return jdbc.query(CHAT + "WHERE guest_hash = ?", TeamChatStore::chat, hash).stream().findFirst();
    }

    /** The account's conversation, made when it has none, locked until the transaction ends. */
    public Chat lockOfUser(long userId, Instant now) {
        jdbc.update("INSERT INTO team_chats (user_id, last_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING", userId,
                Timestamp.from(now));
        return jdbc.queryForObject(CHAT + "WHERE user_id = ? FOR UPDATE", TeamChatStore::chat, userId);
    }

    public Optional<Chat> lock(long id) {
        return jdbc.query(CHAT + "WHERE id = ? FOR UPDATE", TeamChatStore::chat, id).stream().findFirst();
    }

    public long addGuest(String hash, String name, String contact, Instant now) {
        return jdbc.queryForObject("""
                INSERT INTO team_chats (guest_hash, guest_name, guest_contact, last_at) VALUES (?, ?, ?, ?) RETURNING id
                """, Long.class, hash, name, contact, Timestamp.from(now));
    }

    /**
     * The conversation a guest started since {@code since} with this very message, whose answer was lost: the id is
     * random and only the browser that made it knows it. Two such requests at once wait for each other.
     */
    public Optional<Long> startedWith(UUID clientId, Instant since) {
        jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", "team-chat:" + clientId);
        return jdbc.queryForList("""
                SELECT c.id FROM team_chats c JOIN team_messages m ON m.chat_id = c.id
                WHERE c.user_id IS NULL AND c.created_at > ? AND m.client_id = ? AND m.sender = 'WRITER'
                ORDER BY c.id LIMIT 1
                """, Long.class, Timestamp.from(since), clientId).stream().findFirst();
    }

    /** A new key for the guest, with the name and contact as typed the last time; the old key opens nothing. */
    public void startAgain(long chatId, String hash, String name, String contact) {
        jdbc.update("UPDATE team_chats SET guest_hash = ?, guest_name = ?, guest_contact = ? WHERE id = ?", hash, name,
                contact, chatId);
    }

    /** Whether the conversation has a message with this id and another text. */
    public boolean saysOtherwise(long chatId, UUID clientId, String text) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM team_messages WHERE chat_id = ? AND client_id = ? AND text <> ?", Integer.class,
                chatId, clientId, text) > 0;
    }

    /** False when the conversation has a message with this id. */
    public boolean add(long chatId, UUID clientId, TeamChatSender sender, String text, String productSlug, Long adminId,
            Instant now) {
        return jdbc.update("""
                INSERT INTO team_messages (chat_id, client_id, sender, text, product_id, admin_id, created_at)
                VALUES (?, ?, ?, ?, (SELECT p.id FROM products p JOIN stores s ON s.id = p.store_id
                                     WHERE p.slug = ? AND p.deleted_at IS NULL AND p.published_at IS NOT NULL
                                       AND s.status = 'APPROVED' LIMIT 1), ?, ?)
                ON CONFLICT (chat_id, client_id) DO NOTHING
                """, chatId, clientId, sender.name(), text, productSlug, adminId, Timestamp.from(now)) == 1;
    }

    /** After a message: the conversation is open and waits only when the writer had the last word. */
    public void wrote(long chatId, TeamChatSender sender, Instant now) {
        jdbc.update("UPDATE team_chats SET status = 'OPEN', waiting = ?, last_at = ? WHERE id = ?",
                sender == TeamChatSender.WRITER, Timestamp.from(now), chatId);
    }

    /** A closed conversation waits for nobody; opened again it waits when the writer still has the last word. */
    public void setStatus(long chatId, TeamChatStatus status) {
        jdbc.update("""
                UPDATE team_chats SET status = ?, waiting = ? AND coalesce((SELECT m.sender = 'WRITER'
                    FROM team_messages m WHERE m.chat_id = team_chats.id ORDER BY m.id DESC LIMIT 1), FALSE)
                WHERE id = ?
                """, status.name(), status == TeamChatStatus.OPEN, chatId);
    }

    public void delete(long chatId) {
        jdbc.update("DELETE FROM team_chats WHERE id = ?", chatId);
    }

    /** Never back, and never past the last message there is. */
    public void read(long chatId, long seq) {
        jdbc.update("""
                UPDATE team_chats SET writer_read = greatest(writer_read, least(?,
                    coalesce((SELECT max(id) FROM team_messages WHERE chat_id = ?), 0)))
                WHERE id = ?
                """, seq, chatId, chatId);
    }

    /** Answers the writer has not seen. */
    public int unread(Chat chat) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM team_messages WHERE chat_id = ? AND sender = 'TEAM' AND id > ?", Integer.class,
                chat.id(), chat.writerRead());
    }

    public Optional<Instant> lastAt(long chatId) {
        return Optional.ofNullable(jdbc.queryForObject("SELECT max(created_at) FROM team_messages WHERE chat_id = ?",
                Timestamp.class, chatId)).map(Timestamp::toInstant);
    }

    /**
     * The newest {@code limit} messages, newest first, without a gap: those since {@code from}, and before them as far
     * back as the first answer the writer has not seen and the writer's own last message (#706).
     */
    public List<TeamMessageDto> latest(Chat chat, Instant from, int limit) {
        return jdbc.query(MESSAGE + """
                WHERE m.chat_id = ? AND m.id >= least(
                    (SELECT min(id) FROM team_messages WHERE chat_id = ? AND created_at >= ?),
                    (SELECT min(id) FROM team_messages WHERE chat_id = ? AND sender = 'TEAM' AND id > ?),
                    (SELECT max(id) FROM team_messages WHERE chat_id = ? AND sender = 'WRITER'))
                ORDER BY m.id DESC LIMIT ?
                """, TeamChatStore::message, chat.id(), chat.id(), Timestamp.from(from), chat.id(), chat.writerRead(),
                chat.id(), limit);
    }

    /** The {@code limit} messages before {@code seq}, newest first. */
    public List<TeamMessageDto> before(long chatId, long seq, int limit) {
        return jdbc.query(MESSAGE + "WHERE m.chat_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?",
                TeamChatStore::message, chatId, seq, limit);
    }

    /** The first {@code limit} messages after {@code seq}, oldest first. */
    public List<TeamMessageDto> after(long chatId, long seq, int limit) {
        return jdbc.query(MESSAGE + "WHERE m.chat_id = ? AND m.id > ? ORDER BY m.id LIMIT ?", TeamChatStore::message,
                chatId, seq, limit);
    }

    public List<TeamMessageDto> page(long chatId, int limit, long offset) {
        return jdbc.query(MESSAGE + "WHERE m.chat_id = ? ORDER BY m.id LIMIT ? OFFSET ?", TeamChatStore::message, chatId,
                limit, offset);
    }

    // ------------------------------------------------------------------ admin

    /** Unanswered ones first, then the newest. */
    public List<AdminTeamChatDto> chats(Boolean stores, String q, int limit, long offset) {
        return jdbc.query(ADMIN + CHATS + LAST + FOUND + "ORDER BY c.waiting DESC, c.last_at DESC, c.id LIMIT ? OFFSET ?",
                TeamChatStore::admin, stores, stores, q, q, q, limit, offset);
    }

    public long count(Boolean stores, String q) {
        return jdbc.queryForObject("SELECT count(*) " + CHATS + LAST + FOUND, Long.class, stores, stores, q, q, q);
    }

    public long waiting() {
        return jdbc.queryForObject("SELECT count(*) FROM team_chats WHERE waiting", Long.class);
    }

    public Optional<AdminTeamChatDto> chat(long id) {
        return jdbc.query(ADMIN + CHATS + LAST + "WHERE c.id = ?", TeamChatStore::admin, id).stream().findFirst();
    }

    private static Chat chat(ResultSet row, int n) throws SQLException {
        return new Chat(row.getLong("id"), row.getObject("user_id", Long.class), row.getString("guest_name"),
                TeamChatStatus.valueOf(row.getString("status")), row.getLong("writer_read"), row.getBoolean("waiting"));
    }

    private static TeamMessageDto message(ResultSet row, int n) throws SQLException {
        String slug = row.getString("slug");
        return new TeamMessageDto(row.getLong("id"), row.getObject("client_id", UUID.class),
                row.getTimestamp("created_at").toInstant(), TeamChatSender.valueOf(row.getString("sender")),
                row.getString("text"), slug == null ? null : new TeamMessageDto.Product(slug, LocalizedTextDto.of(
                        LocalizedText.of(row.getString("name_az"), row.getString("name_en"),
                                row.getString("name_ru")))));
    }

    private static AdminTeamChatDto admin(ResultSet row, int n) throws SQLException {
        return new AdminTeamChatDto(row.getLong("id"), TeamChatWriter.valueOf(row.getString("writer")),
                row.getString("name"), row.getString("contact"), row.getObject("store_id", Long.class),
                TeamChatStatus.valueOf(row.getString("status")), row.getBoolean("waiting"),
                row.getTimestamp("last_at").toInstant(),
                TeamChatSender.valueOf(row.getString("last_from")), row.getLong("messages"));
    }
}
