package az.jeparla.admin.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * An uploaded studio photo of a waiting product (#646).
 *
 * @param aiGenerated made or edited with AI; the admin says it each time, it is stored with the photo (#503)
 */
public record StudioPhotoRequest(@NotBlank @Size(max = 200) String key, @NotNull Boolean aiGenerated) {
}
