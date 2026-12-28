package az.jeparla.sample.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The token of a take-over link, in the body so that it is in no address and no log. */
public record SampleTokenRequest(@NotBlank @Size(max = 128) String token) {

    @Override
    public String toString() {
        return "SampleTokenRequest[token=***]";
    }
}
