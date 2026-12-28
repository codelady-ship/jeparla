package az.jeparla.sample.dto;

import az.jeparla.auth.AzMobilePhone;
import az.jeparla.sample.SampleRequestKind;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** "This is my store" or "remove this page"; the phone is how the team answers. */
public record SamplePublicRequest(
        @NotNull SampleRequestKind kind,
        @NotBlank @Size(max = 32) @AzMobilePhone String phone,
        @Size(max = 500) String note) {
}
