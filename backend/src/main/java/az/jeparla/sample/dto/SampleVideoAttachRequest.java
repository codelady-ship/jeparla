package az.jeparla.sample.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The uploaded video of a sample product; the stored file must have this SHA-256. */
public record SampleVideoAttachRequest(
        @NotBlank @Size(max = 200) String key,
        @NotBlank @Pattern(regexp = "^[0-9a-f]{64}$") String sha256,
        boolean aiGenerated) {
}
