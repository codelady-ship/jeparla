package az.jeparla.merchant.dto;

import az.jeparla.auth.AzMobilePhone;
import az.jeparla.auth.PhoneNumbers;
import az.jeparla.store.StoreBranch;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * One branch as the seller edits it (#474). The name and the manager's name may be empty; the number is required, so
 * that a buyer always has someone to call.
 */
@Schema(name = "StoreBranchForm")
public record StoreBranchForm(
        @Size(max = 80) @Pattern(regexp = StoreProfileRequest.LEGAL_NAME) String name,
        @NotBlank @Size(max = 60) String city,
        @NotBlank @Size(max = 200) @Pattern(regexp = ADDRESS) String address,
        @Size(max = 80) @Pattern(regexp = StoreProfileRequest.LEGAL_NAME) String contactName,
        @NotBlank @Size(max = 32) @AzMobilePhone String phone,
        boolean hasWhatsapp) {

    /** At least 5 characters once the spaces around them are gone (V85). */
    static final String ADDRESS = "^\\s*\\S.{3,}\\S\\s*$";

    static StoreBranchForm of(StoreBranch branch) {
        return new StoreBranchForm(branch.name() == null ? "" : branch.name(), branch.city(), branch.address(),
                branch.contactName() == null ? "" : branch.contactName(), branch.phone(), branch.hasWhatsapp());
    }

    public StoreBranch toBranch() {
        return new StoreBranch(textOrNull(name), city.strip(), address.strip(), textOrNull(contactName),
                PhoneNumbers.normalize(phone), hasWhatsapp);
    }

    private static String textOrNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
