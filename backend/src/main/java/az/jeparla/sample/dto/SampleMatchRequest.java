package az.jeparla.sample.dto;

import jakarta.validation.constraints.Size;

/**
 * What the admin's files say about whose they are.
 *
 * @param slug the page itself, when it is known already; then the rest is not looked at
 */
public record SampleMatchRequest(@Size(max = 120) String slug, @Size(max = 80) String name,
        @Size(max = 200) String instagram, @Size(max = 32) String whatsapp) {
}
