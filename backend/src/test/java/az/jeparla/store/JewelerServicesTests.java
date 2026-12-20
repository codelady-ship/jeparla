package az.jeparla.store;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.store.dto.JewelerServicesDto;
import az.jeparla.store.dto.JewelerServicesDto.RepairContactDto;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** What a store buys and repairs (#401): the contact only goes with a repair. */
class JewelerServicesTests {

    private final Store store = new Store(null, "s", "S", "Bakı", "Nizami 5", "+994500000001", LegalType.COMPANY, null);

    @Test
    void aStoreWithoutServicesHasNone() {
        assertThat(JewelerServicesDto.of(store)).isNull();
        assertThat(JewelerServiceFilter.REPAIR.matches(store)).isFalse();
        assertThat(JewelerServiceFilter.BUY.matches(store)).isFalse();
    }

    @Test
    void theRepairNumberFallsBackToTheStoreWhatsApp() {
        store.declareJewelerServices(Set.of(), Set.of(ServiceMaterial.DIAMOND, ServiceMaterial.GOLD), Set.of(),
                " Usta Elçin ", null);
        assertThat(JewelerServicesDto.of(store)).isEqualTo(new JewelerServicesDto(List.of(),
                List.of(ServiceMaterial.GOLD, ServiceMaterial.DIAMOND), List.of(),
                new RepairContactDto("Usta Elçin", "+994500000001")));

        store.declareJewelerServices(Set.of(), Set.of(ServiceMaterial.GOLD), Set.of(), " ", "+994500000002");
        assertThat(JewelerServicesDto.of(store).repairContact())
                .isEqualTo(new RepairContactDto(null, "+994500000002"));
        assertThat(JewelerServiceFilter.REPAIR.matches(store)).isTrue();
        assertThat(JewelerServiceFilter.BUY.matches(store)).isFalse();
    }

    @Test
    void turningRepairOffForgetsTheContact() {
        store.declareJewelerServices(Set.of(), Set.of(ServiceMaterial.GOLD), Set.of(), "Usta Elçin", "+994500000002");
        store.declareJewelerServices(Set.of(ServiceMaterial.SILVER), Set.of(), Set.of(), "Usta Elçin", "+994500000002");

        assertThat(store.getRepairContactName()).isNull();
        assertThat(store.getRepairContactPhone()).isNull();
        assertThat(JewelerServicesDto.of(store))
                .isEqualTo(new JewelerServicesDto(List.of(ServiceMaterial.SILVER), List.of(), List.of(), null));
        assertThat(JewelerServiceFilter.BUY.matches(store)).isTrue();
    }

    @Test
    void aStoreThatOnlyMakesJewelryKeepsTheContact() {
        store.declareJewelerServices(Set.of(), Set.of(), Set.of(ServiceMaterial.GOLD), "Usta Elçin", "+994500000002");

        assertThat(JewelerServicesDto.of(store)).isEqualTo(new JewelerServicesDto(List.of(), List.of(),
                List.of(ServiceMaterial.GOLD), new RepairContactDto("Usta Elçin", "+994500000002")));
        assertThat(JewelerServiceFilter.MAKE.matches(store)).isTrue();
        assertThat(JewelerServiceFilter.REPAIR.matches(store)).isFalse();
    }
}
