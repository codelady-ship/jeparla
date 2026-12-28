package az.jeparla.ai.dto;

/** An active AI model of the library as the public sign-up page shows it (#582): nothing of its admin data. */
public record PublicAiModelDto(long id, String name, String imageUrl) {
}
