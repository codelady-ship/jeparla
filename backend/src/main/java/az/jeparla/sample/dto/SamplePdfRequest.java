package az.jeparla.sample.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The key of an uploaded catalog PDF. */
public record SamplePdfRequest(@NotBlank @Size(max = 200) String key) {
}
