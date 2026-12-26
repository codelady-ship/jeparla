package az.jeparla.admin;

import az.jeparla.common.persistence.NoDeleteRepository;
import java.util.Collection;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Append-only audit log. Old rows are removed by a retention job with SQL, not through this API. */
public interface AuditLogRepository extends NoDeleteRepository<AuditLog, Long> {

    /** Every word of {@code words} (folded, one space between, may be empty) is part of the entry's texts. */
    String MATCHES = """
            FROM audit_logs a
            WHERE a.target_type IN (:types)
              AND NOT EXISTS (
                  SELECT 1 FROM unnest(string_to_array(CAST(:words AS TEXT), ' ')) AS w (word)
                  WHERE jeparla_fold(concat_ws(' ', a.target_name, a.actor_label, a.reason))
                      NOT LIKE '%' || w.word || '%')
            """;

    /** Admin audit page, newest first. Pass an unsorted pageable. */
    @Query(nativeQuery = true, value = "SELECT a.* " + MATCHES + " ORDER BY a.created_at DESC, a.id DESC",
            countQuery = "SELECT count(*) " + MATCHES)
    Page<AuditLog> search(@Param("types") Collection<String> types, @Param("words") String words, Pageable pageable);

    Page<AuditLog> findByTargetTypeAndTargetIdOrderByCreatedAtDesc(AuditTargetType targetType, String targetId,
            Pageable pageable);

    Page<AuditLog> findByActorIdOrderByCreatedAtDesc(Long actorId, Pageable pageable);
}
