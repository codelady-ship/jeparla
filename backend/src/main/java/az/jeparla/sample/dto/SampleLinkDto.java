package az.jeparla.sample.dto;

import java.time.Instant;

/** A take-over link for the store, answered once: only the hash of its token is stored. */
public record SampleLinkDto(String url, Instant expiresAt) {

    @Override
    public String toString() {
        return "SampleLinkDto[url=***, expiresAt=" + expiresAt + "]";
    }
}
