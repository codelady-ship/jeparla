package az.jeparla.contact;

import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.contact.dto.AdminPromptDto;
import az.jeparla.contact.dto.ContactPromptDto;
import az.jeparla.contact.dto.PromptRequest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/** Questions, answers, counters and replies (#361, V115) in plain SQL. */
@Repository
public class ContactPromptStore {

    private static final String PROMPTS = """
            SELECT id, category_id, title_az, title_en, title_ru, reply_az, reply_en, reply_ru, size_guide, precious_only,
                   sort_order, active
            FROM contact_prompts
            """;

    private final JdbcTemplate jdbc;

    public ContactPromptStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Every question, hidden ones too, with its answers that are in use. */
    public List<AdminPromptDto> all() {
        return withOptions(jdbc.query(PROMPTS + "ORDER BY sort_order, id", ContactPromptStore::prompt));
    }

    /** Shown questions of the category, of its parents and of every product, each with its answers. */
    public List<AdminPromptDto> forCategory(long categoryId) {
        return withOptions(jdbc.query(PROMPTS + """
                WHERE active AND (category_id IS NULL OR category_id IN (
                    WITH RECURSIVE up AS (
                        SELECT id, parent_id FROM categories WHERE id = ?
                        UNION
                        SELECT c.id, c.parent_id FROM categories c JOIN up ON c.id = up.parent_id)
                    SELECT id FROM up))
                ORDER BY sort_order, id
                """, ContactPromptStore::prompt, categoryId));
    }

    private List<AdminPromptDto> withOptions(List<AdminPromptDto> prompts) {
        if (prompts.isEmpty()) {
            return prompts;
        }
        Map<Long, List<ContactPromptDto.Option>> options = new HashMap<>();
        jdbc.query("""
                SELECT id, prompt_id, label_az, label_en, label_ru FROM contact_prompt_options
                WHERE active AND prompt_id = ANY (?) ORDER BY sort_order, id
                """, rs -> {
                    options.computeIfAbsent(rs.getLong("prompt_id"), id -> new ArrayList<>())
                            .add(new ContactPromptDto.Option(rs.getLong("id"), text(rs, "label")));
                }, (Object) prompts.stream().map(AdminPromptDto::id).toArray(Long[]::new));
        return prompts.stream().map(p -> new AdminPromptDto(p.id(), p.categoryId(), p.title(), p.reply(), p.sizeGuide(),
                p.preciousOnly(), p.sortOrder(), p.active(), options.getOrDefault(p.id(), List.of()))).toList();
    }

    private static AdminPromptDto prompt(ResultSet rs, int row) throws SQLException {
        return new AdminPromptDto(rs.getLong("id"), rs.getObject("category_id", Long.class), text(rs, "title"),
                text(rs, "reply"), rs.getBoolean("size_guide"), rs.getBoolean("precious_only"), rs.getInt("sort_order"),
                rs.getBoolean("active"),
                List.of());
    }

    private static LocalizedTextDto text(ResultSet rs, String column) throws SQLException {
        return new LocalizedTextDto(rs.getString(column + "_az"), rs.getString(column + "_en"),
                rs.getString(column + "_ru"));
    }

    // ------------------------------------------------------------------ admin

    public long count() {
        Long count = jdbc.queryForObject("SELECT count(*) FROM contact_prompts", Long.class);
        return count == null ? 0 : count;
    }

    public boolean categoryExists(long categoryId) {
        return !jdbc.queryForList("SELECT id FROM categories WHERE id = ?", Long.class, categoryId).isEmpty();
    }

    /** The answers of a question, taken away ones too. Locks the question; empty when there is none. */
    public List<Long> lockOptions(long promptId) {
        if (jdbc.queryForList("SELECT id FROM contact_prompts WHERE id = ? FOR UPDATE", Long.class, promptId).isEmpty()) {
            return List.of();
        }
        return jdbc.queryForList("SELECT id FROM contact_prompt_options WHERE prompt_id = ?", Long.class, promptId);
    }

    public long insert(PromptRequest r) {
        Long id = jdbc.queryForObject("""
                INSERT INTO contact_prompts (category_id, title_az, title_en, title_ru, reply_az, reply_en, reply_ru,
                                             size_guide, precious_only, sort_order, active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, r.categoryId(), r.title().az().strip(), r.title().en().strip(), r.title().ru().strip(),
                r.reply().az().strip(), r.reply().en().strip(), r.reply().ru().strip(), r.sizeGuide(),
                r.preciousOnly(), r.sortOrder(), r.active());
        saveOptions(id, r.options());
        return id;
    }

    public void update(long id, PromptRequest r) {
        jdbc.update("""
                UPDATE contact_prompts SET category_id = ?, title_az = ?, title_en = ?, title_ru = ?, reply_az = ?,
                    reply_en = ?, reply_ru = ?, size_guide = ?, precious_only = ?, sort_order = ?, active = ?, updated_at = now()
                WHERE id = ?
                """, r.categoryId(), r.title().az().strip(), r.title().en().strip(), r.title().ru().strip(),
                r.reply().az().strip(), r.reply().en().strip(), r.reply().ru().strip(), r.sizeGuide(),
                r.preciousOnly(), r.sortOrder(), r.active(), id);
        jdbc.update("UPDATE contact_prompt_options SET active = FALSE WHERE prompt_id = ?", id);
        saveOptions(id, r.options());
    }

    private void saveOptions(long promptId, List<PromptRequest.Option> options) {
        int order = 0;
        for (PromptRequest.Option option : options) {
            order += 10;
            PromptRequest.Text label = option.label();
            if (option.id() == null) {
                jdbc.update("""
                        INSERT INTO contact_prompt_options (prompt_id, label_az, label_en, label_ru, sort_order)
                        VALUES (?, ?, ?, ?, ?)
                        """, promptId, label.az().strip(), label.en().strip(), label.ru().strip(), order);
            } else {
                jdbc.update("""
                        UPDATE contact_prompt_options
                        SET label_az = ?, label_en = ?, label_ru = ?, sort_order = ?, active = TRUE
                        WHERE id = ? AND prompt_id = ?
                        """, label.az().strip(), label.en().strip(), label.ru().strip(), order, option.id(), promptId);
            }
        }
    }

    // ------------------------------------------------------------------ counters

    /** Counts one sent message: at most one answer per question, only answers in use. */
    public void countAnswers(long storeId, Collection<Long> optionIds, LocalDate day) {
        jdbc.update("""
                INSERT INTO contact_answer_clicks (store_id, option_id, day, clicks)
                SELECT ?, id, ?, 1 FROM (
                    SELECT DISTINCT ON (o.prompt_id) o.id FROM contact_prompt_options o
                    JOIN contact_prompts p ON p.id = o.prompt_id
                    WHERE o.id = ANY (?) AND o.active AND p.active ORDER BY o.prompt_id, o.id) chosen
                ORDER BY id
                ON CONFLICT (store_id, option_id, day) DO UPDATE SET clicks = contact_answer_clicks.clicks + 1
                """, storeId, day, optionIds.toArray(Long[]::new));
    }

    /** A counted answer; one that was taken away since is still named. */
    public record Counted(long promptId, LocalizedTextDto label, long clicks) {
    }

    /** The store's counters since {@code from}, the most chosen first. */
    public List<Counted> counted(long storeId, LocalDate from) {
        return jdbc.query("""
                SELECT o.prompt_id, o.label_az, o.label_en, o.label_ru, sum(c.clicks) AS clicks
                FROM contact_answer_clicks c JOIN contact_prompt_options o ON o.id = c.option_id
                WHERE c.store_id = ? AND c.day >= ?
                GROUP BY o.id ORDER BY clicks DESC, o.sort_order, o.id
                """, (rs, row) -> new Counted(rs.getLong("prompt_id"), text(rs, "label"), rs.getLong("clicks")),
                storeId, from);
    }

    // ------------------------------------------------------------------ replies

    public Map<Long, String> replies(long storeId) {
        Map<Long, String> replies = new LinkedHashMap<>();
        jdbc.query("SELECT prompt_id, body FROM store_replies WHERE store_id = ?",
                rs -> {
                    replies.put(rs.getLong("prompt_id"), rs.getString("body"));
                }, storeId);
        return replies;
    }

    /** False when the question does not exist or is hidden. */
    public boolean saveReply(long storeId, long promptId, String body) {
        return jdbc.update("""
                INSERT INTO store_replies (store_id, prompt_id, body)
                SELECT ?, id, ? FROM contact_prompts WHERE id = ? AND active
                ON CONFLICT (store_id, prompt_id) DO UPDATE SET body = EXCLUDED.body, updated_at = now()
                """, storeId, body, promptId) > 0;
    }

    public void deleteReply(long storeId, long promptId) {
        jdbc.update("DELETE FROM store_replies WHERE store_id = ? AND prompt_id = ?", storeId, promptId);
    }
}
