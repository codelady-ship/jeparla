package az.jeparla.admin.dto;

import jakarta.validation.constraints.NotNull;
import java.time.Instant;

/**
 * The single photos of a store are prepared.
 *
 * @param until {@code createdAt} of the newest photo the admin saw: one uploaded meanwhile keeps waiting
 */
public record PhotosDoneRequest(@NotNull Instant until) {
}
