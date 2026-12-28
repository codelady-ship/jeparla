package az.jeparla.chat.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * What was saved. The messages always are; {@code stored} is false when another device saved the state since
 * {@code baseVersion}: the browser reads the chat again and puts its own changes on top.
 */
@Schema(name = "ChatSync", requiredProperties = {"version", "stored"})
public record ChatSyncDto(long version, boolean stored) {
}
