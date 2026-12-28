package az.jeparla.chat.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/** A seller account that has not opened a store yet, so it has no chat to keep. */
@Schema(name = "AdminSellerWithoutStore", requiredProperties = {"userId", "name", "createdAt"})
public record AdminSellerWithoutStoreDto(long userId, String name, String contact, Instant createdAt) {
}
