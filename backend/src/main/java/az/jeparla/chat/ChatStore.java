package az.jeparla.chat;

import az.jeparla.chat.dto.AdminChatDto;
import az.jeparla.chat.dto.AdminSellerWithoutStoreDto;
import az.jeparla.chat.dto.ChatMessageDto;
import az.jeparla.store.StoreStatus;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The SQL of the store chats (#632, V104). Every statement about messages names the store. */
@Repository
public class ChatStore {

    private static final String MESSAGE = "SELECT id, client_id, sender, content, written_at FROM chat_messages ";

    private static final String CHATS = """
            FROM stores s
            JOIN (SELECT store_id, max(written_at) FILTER (WHERE sender = 'SELLER') AS last_at, count(*) AS messages,
                         sum(sent_count) AS sent
                  FROM chat_messages GROUP BY store_id) m ON m.store_id = s.id AND m.last_at IS NOT NULL
            JOIN users u ON u.id = s.owner_id
            LEFT JOIN chat_states c ON c.store_id = s.id
            """;

    private static final String CHAT = """
            SELECT s.id, s.name, s.status, m.last_at, m.messages, m.sent, coalesce(c.unfinished, 0) AS unfinished,
                   c.stop,
                   (SELECT t.content ->> 'text' FROM chat_messages t
                    WHERE t.store_id = s.id AND t.sender = 'SELLER' AND t.content ->> 'text' IS NOT NULL
                    ORDER BY t.written_at DESC, t.id DESC LIMIT 1) AS last_text
            """;

    /** Store, seller or anything the seller wrote; {@code ''} finds all. */
    private static final String FOUND = """
            WHERE (? = '' OR strpos(lower(s.name), lower(?)) > 0 OR strpos(lower(u.display_name), lower(?)) > 0
                   OR EXISTS (SELECT 1 FROM chat_messages t WHERE t.store_id = s.id AND t.sender = 'SELLER'
                              AND strpos(lower(t.content ->> 'text'), lower(?)) > 0))
            """;

    private static final String WITHOUT_STORE = """
            FROM users u
            WHERE EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                          WHERE ur.user_id = u.id AND r.name = 'MERCHANT')
              AND NOT EXISTS (SELECT 1 FROM stores s WHERE s.owner_id = u.id)
            """;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final JdbcTemplate jdbc;

    public ChatStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The saved state; {@code device} is the page that saved it. */
    public record Saved(long version, UUID device, JsonNode state) {
    }

    /** Locks the store's chat until the transaction ends: two devices take turns. */
    public Saved lock(long storeId) {
        jdbc.update("INSERT INTO chat_states (store_id) VALUES (?) ON CONFLICT (store_id) DO NOTHING", storeId);
        return jdbc.queryForObject("SELECT version, device, state FROM chat_states WHERE store_id = ? FOR UPDATE",
                ChatStore::saved, storeId);
    }

    public Optional<Saved> saved(long storeId) {
        return jdbc.query("SELECT version, device, state FROM chat_states WHERE store_id = ?", ChatStore::saved,
                storeId).stream().findFirst();
    }

    /** Writes the message unless the store has one with this id. */
    public void add(long storeId, UUID clientId, ChatSender sender, String content, int sentCount, Instant writtenAt) {
        jdbc.update("""
                INSERT INTO chat_messages (store_id, client_id, sender, content, sent_count, written_at)
                VALUES (?, ?, ?, ?::jsonb, ?, ?)
                ON CONFLICT (store_id, client_id) DO NOTHING
                """, storeId, clientId, sender.name(), content, sentCount, Timestamp.from(writtenAt));
    }

    public boolean sellerWrote(long storeId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM chat_messages WHERE store_id = ? AND sender = 'SELLER')", Boolean.class,
                storeId));
    }

    public long receivedSince(long storeId, Instant since) {
        return jdbc.queryForObject("SELECT count(*) FROM chat_messages WHERE store_id = ? AND created_at > ?",
                Long.class, storeId, Timestamp.from(since));
    }

    /** Saves the state; the new version. */
    public long save(long storeId, UUID device, String state, String stop, int unfinished, Instant now) {
        return jdbc.queryForObject("""
                UPDATE chat_states
                SET version = version + 1, device = ?, state = ?::jsonb, stop = ?::jsonb, unfinished = ?,
                    updated_at = ?
                WHERE store_id = ? RETURNING version
                """, Long.class, device, state, stop, unfinished, Timestamp.from(now), storeId);
    }

    /** When the seller last wrote; when nobody but the bot did, its last line. */
    public Optional<Instant> lastWritten(long storeId) {
        return Optional.ofNullable(jdbc.queryForObject("""
                SELECT coalesce(max(written_at) FILTER (WHERE sender = 'SELLER'), max(written_at))
                FROM chat_messages WHERE store_id = ?
                """, Timestamp.class, storeId)).map(Timestamp::toInstant);
    }

    /** The newest {@code limit} messages since {@code from}, newest first. */
    public List<ChatMessageDto> since(long storeId, Instant from, int limit) {
        return jdbc.query(MESSAGE + """
                WHERE store_id = ? AND written_at >= ? ORDER BY written_at DESC, id DESC LIMIT ?
                """, ChatStore::message, storeId, Timestamp.from(from), limit);
    }

    /** Whether {@code seq} is a message of this store. */
    public boolean has(long storeId, long seq) {
        return jdbc.queryForObject("SELECT count(*) FROM chat_messages WHERE store_id = ? AND id = ?", Long.class,
                storeId, seq) > 0;
    }

    /** The {@code limit} messages before the message {@code seq} of the same store, newest first. */
    public List<ChatMessageDto> before(long storeId, long seq, int limit) {
        return jdbc.query(MESSAGE + """
                WHERE store_id = ?
                  AND (written_at, id) < (SELECT b.written_at, b.id FROM chat_messages b
                                          WHERE b.store_id = ? AND b.id = ?)
                ORDER BY written_at DESC, id DESC LIMIT ?
                """, ChatStore::message, storeId, storeId, seq, limit);
    }

    /** From the first message on. */
    public List<ChatMessageDto> page(long storeId, int limit, long offset) {
        return jdbc.query(MESSAGE + "WHERE store_id = ? ORDER BY written_at, id LIMIT ? OFFSET ?",
                ChatStore::message, storeId, limit, offset);
    }

    /** Stores that wrote, the last one first. */
    public List<AdminChatDto> chats(String q, int limit, long offset) {
        return jdbc.query(CHAT + CHATS + FOUND + "ORDER BY m.last_at DESC, s.id LIMIT ? OFFSET ?",
                ChatStore::chat, q, q, q, q, limit, offset);
    }

    public long countChats(String q) {
        return jdbc.queryForObject("SELECT count(*) " + CHATS + FOUND, Long.class, q, q, q, q);
    }

    public Optional<AdminChatDto> chat(long storeId) {
        return jdbc.query(CHAT + CHATS + "WHERE s.id = ?", ChatStore::chat, storeId).stream().findFirst();
    }

    /** Seller accounts without a store, the newest first. */
    public List<AdminSellerWithoutStoreDto> withoutStore(int limit, long offset) {
        return jdbc.query("SELECT u.id, u.display_name, coalesce(u.phone, u.email) AS contact, u.created_at "
                        + WITHOUT_STORE + "ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?",
                (row, n) -> new AdminSellerWithoutStoreDto(row.getLong("id"), row.getString("display_name"),
                        row.getString("contact"), row.getTimestamp("created_at").toInstant()), limit, offset);
    }

    public long countWithoutStore() {
        return jdbc.queryForObject("SELECT count(*) " + WITHOUT_STORE, Long.class);
    }

    private static Saved saved(ResultSet row, int n) throws SQLException {
        return new Saved(row.getLong("version"), row.getObject("device", UUID.class), json(row, "state"));
    }

    private static ChatMessageDto message(ResultSet row, int n) throws SQLException {
        return new ChatMessageDto(row.getLong("id"), row.getObject("client_id", UUID.class),
                row.getTimestamp("written_at").toInstant(), ChatSender.valueOf(row.getString("sender")),
                json(row, "content"));
    }

    private static AdminChatDto chat(ResultSet row, int n) throws SQLException {
        return new AdminChatDto(row.getLong("id"), row.getString("name"), StoreStatus.valueOf(row.getString("status")),
                row.getTimestamp("last_at").toInstant(), row.getString("last_text"), row.getLong("messages"),
                row.getLong("sent"), row.getInt("unfinished"), json(row, "stop"));
    }

    private static JsonNode json(ResultSet row, String column) throws SQLException {
        String value = row.getString(column);
        return value == null ? null : JSON.readTree(value);
    }
}
