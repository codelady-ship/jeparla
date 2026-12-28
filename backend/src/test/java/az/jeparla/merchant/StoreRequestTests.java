package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.merchant.dto.StoreRequest;
import az.jeparla.store.LegalType;
import az.jeparla.store.SellerKind;
import org.junit.jupiter.api.Test;

/** #657: an application that lands in a log or an error text names no number, address or token. */
class StoreRequestTests {

    @Test
    void theTextHidesPersonalDataAndTheToken() {
        StoreRequest request = new StoreRequest("Test Zərgər", "+994501112233", "+994552223344", "Bakı",
                "Test küçəsi 1", "@test.zerger", "Təsvir", null, LegalType.values()[0], "1234567890",
                SellerKind.PRECIOUS, true, "secret-token");

        assertThat(request.toString()).contains("Test Zərgər", "PRECIOUS").doesNotContain("112233", "223344",
                "küçəsi", "1234567890", "secret-token");
    }
}
