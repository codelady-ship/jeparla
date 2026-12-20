package az.jeparla.merchant.dto;

import az.jeparla.auth.AzMobilePhone;
import az.jeparla.store.ServiceMaterial;
import az.jeparla.store.Store;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * What the store buys, repairs and makes to order, as the seller edits it (V81, V83). Sent as a whole: a missing list
 * is an empty one. The contact is kept only while the store repairs or makes something.
 *
 * @param makes        only with a tax ID: 409 {@code merchant.makes_tax_id} without one
 * @param contactName  public name of the jeweler, empty when none
 * @param contactPhone public number for repairs and orders, empty to use the store's WhatsApp number
 */
@Schema(name = "JewelerServicesForm")
public record JewelerServicesForm(
        Set<ServiceMaterial> buys,
        Set<ServiceMaterial> repairs,
        Set<ServiceMaterial> makes,
        @Size(max = 80) @Pattern(regexp = StoreProfileRequest.LEGAL_NAME) String contactName,
        @Size(max = 32) @AzMobilePhone String contactPhone) {

    public JewelerServicesForm {
        buys = buys == null ? Set.of() : buys;
        repairs = repairs == null ? Set.of() : repairs;
        makes = makes == null ? Set.of() : makes;
    }

    static JewelerServicesForm of(Store store) {
        return new JewelerServicesForm(new LinkedHashSet<>(store.getBuys()), new LinkedHashSet<>(store.getRepairs()),
                new LinkedHashSet<>(store.getMakes()),
                store.getRepairContactName() == null ? "" : store.getRepairContactName(),
                store.getRepairContactPhone() == null ? "" : store.getRepairContactPhone());
    }
}
