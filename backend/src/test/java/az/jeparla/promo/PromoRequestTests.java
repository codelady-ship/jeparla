package az.jeparla.promo;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.promo.dto.InfluencerRequest;
import az.jeparla.promo.dto.PromoCodeRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.Test;

/** Names are measured without the spaces around them, so the database never has to refuse one. */
class PromoRequestTests {

    @Test
    void spacesDoNotMakeAShortNameLongEnough() {
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            Validator validator = factory.getValidator();
            assertThat(validator.validate(new PromoCodeRequest("A  ", "0500000000"))).isNotEmpty();
            assertThat(validator.validate(new PromoCodeRequest(" Aynur ", "0500000000"))).isEmpty();
            assertThat(validator.validate(new InfluencerRequest("A "))).isNotEmpty();
            assertThat(validator.validate(new InfluencerRequest(null))).isNotEmpty();
        }
    }

    @Test
    void theCustomerIsNotInTheRequestsText() {
        assertThat(new PromoCodeRequest("Aynur Test", "0500000000").toString()).doesNotContain("Aynur", "0500000000");
    }
}
