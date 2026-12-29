package az.jeparla.sample.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** An Excel file as base64, at most 1 MB of it. */
public record SampleTableRequest(@NotBlank @Size(max = 1_400_000) String xlsx) {
}
