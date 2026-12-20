package az.jeparla.store;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

class TaxIdTests {

    /** Published numbers of large companies. */
    @ParameterizedTest
    @ValueSource(strings = {"9900003611", "9900003871", "9900001881", "1700767721"})
    void realNumbersAreValid(String taxId) {
        assertThat(TaxId.isValid(taxId)).isTrue();
        assertThat(TaxId.legalType(taxId)).isEqualTo(LegalType.COMPANY);
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "1234567890", "1111111111", "9900003621", "9900003613", "990000361", "99000036111",
            "99000036a1", "٩900003611"})
    void madeUpNumbersAreNot(String taxId) {
        assertThat(TaxId.isValid(taxId)).isFalse();
    }

    @Test
    void theLastDigitTellsTheLegalForm() {
        assertThat(TaxId.isValid("1234567802")).isTrue();
        assertThat(TaxId.legalType("1234567802")).isEqualTo(LegalType.SOLE_TRADER);
    }
}
