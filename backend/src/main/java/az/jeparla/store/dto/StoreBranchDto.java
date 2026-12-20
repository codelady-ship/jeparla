package az.jeparla.store.dto;

import az.jeparla.store.StoreBranch;
import io.swagger.v3.oas.annotations.media.Schema;

/** Another address of the store (#474), as the store states it. */
@Schema(name = "StoreBranch", requiredProperties = {"name", "city", "address", "contactName", "phone", "hasWhatsapp"})
public record StoreBranchDto(
        @Schema(nullable = true) String name,
        String city,
        String address,
        @Schema(description = "The manager's name, or null when the store gave none", nullable = true)
        String contactName,
        @Schema(description = "E.164", example = "+994500000001") String phone,
        @Schema(description = "The number also answers on WhatsApp") boolean hasWhatsapp) {

    public static StoreBranchDto of(StoreBranch branch) {
        return new StoreBranchDto(branch.name(), branch.city(), branch.address(), branch.contactName(),
                branch.phone(), branch.hasWhatsapp());
    }
}
