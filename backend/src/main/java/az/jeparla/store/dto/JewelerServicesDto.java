package az.jeparla.store.dto;

import az.jeparla.store.ServiceMaterial;
import az.jeparla.store.Store;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * What the store says it buys and repairs (V81): its own statement, not checked by Jeparla.
 *
 * @param buys          what it buys from people, empty when nothing
 * @param repairs       whose jewelry it repairs, empty when none
 * @param repairContact whom to ask about a repair; null when the store repairs nothing
 */
@Schema(name = "JewelerServices", requiredProperties = {"buys", "repairs", "repairContact"})
public record JewelerServicesDto(
        List<ServiceMaterial> buys,
        List<ServiceMaterial> repairs,
        @Schema(nullable = true) RepairContactDto repairContact) {

    /**
     * @param name  the jeweler's name, or null when the store gave none
     * @param phone E.164: the repair number, or the store's WhatsApp number when there is no separate one
     */
    @Schema(name = "RepairContact", requiredProperties = {"name", "phone"})
    public record RepairContactDto(
            @Schema(nullable = true) String name,
            @Schema(example = "+994500000001") String phone) {
    }

    /** The store's services, or null when it has none: the key is then left out. */
    public static JewelerServicesDto of(Store store) {
        List<ServiceMaterial> buys = store.getBuys();
        List<ServiceMaterial> repairs = store.getRepairs();
        if (buys.isEmpty() && repairs.isEmpty()) {
            return null;
        }
        return new JewelerServicesDto(buys, repairs, repairs.isEmpty() ? null : new RepairContactDto(
                store.getRepairContactName(),
                store.getRepairContactPhone() == null ? store.getWhatsapp() : store.getRepairContactPhone()));
    }
}
