package az.jeparla.auth.dto;

import az.jeparla.common.validation.MaxUtf8Bytes;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * The signed-in user changes their password ({@code POST /api/v1/auth/me/password}, #491). The current one is asked
 * again, so a left-open session alone cannot take the account over. The new one follows the sign-up rules.
 */
public record ChangePasswordRequest(
        @NotBlank @Size(max = 128) String currentPassword,
        @NotBlank @Size(min = 8, max = 128) @MaxUtf8Bytes(72) @Pattern(regexp = PasswordRules.LETTER_AND_DIGIT)
        String newPassword) {

    @Override
    public String toString() {
        return "ChangePasswordRequest[currentPassword=***, newPassword=***]";
    }
}
