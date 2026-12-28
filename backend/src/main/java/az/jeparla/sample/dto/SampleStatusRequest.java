package az.jeparla.sample.dto;

import jakarta.validation.constraints.NotNull;

/** {@code open}: show the page on the site, or hide it. */
public record SampleStatusRequest(@NotNull Boolean open) {
}
