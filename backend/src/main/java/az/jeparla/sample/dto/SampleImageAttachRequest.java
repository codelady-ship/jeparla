package az.jeparla.sample.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** An uploaded photo of a sample product; the stored file must have this SHA-256. */
public record SampleImageAttachRequest(
        @NotBlank @Size(max = 200) String key,
        @NotBlank @Pattern(regexp = "^[0-9a-f]{64}$") String sha256,
        @Min(0) @Max(20) int position,
        boolean aiGenerated) {
}
