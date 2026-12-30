package az.jeparla.teamchat.dto;

import jakarta.validation.constraints.PositiveOrZero;

/** The last message the writer has seen. */
public record TeamChatReadRequest(@PositiveOrZero long seq) {
}
