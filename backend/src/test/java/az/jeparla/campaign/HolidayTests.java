package az.jeparla.campaign;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.common.i18n.LocalizedText;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** The next date of a holiday (#360). */
class HolidayTests {

    private static Holiday holiday(String day, boolean yearly) {
        return new Holiday(LocalizedText.of("Bayram", "Holiday", "Праздник"), LocalDate.parse(day), yearly, true);
    }

    @Test
    void aYearlyHolidayComesBackAndAMovingOneDoesNot() {
        LocalDate today = LocalDate.parse("2028-03-08");
        assertThat(holiday("2027-03-08", true).next(today)).contains(today);
        assertThat(holiday("2027-03-07", true).next(today)).contains(LocalDate.parse("2029-03-07"));
        assertThat(holiday("2027-03-20", true).next(today)).contains(LocalDate.parse("2028-03-20"));
        assertThat(holiday("2028-05-16", false).next(today)).contains(LocalDate.parse("2028-05-16"));
        assertThat(holiday("2028-03-07", false).next(today)).isEmpty();
    }

    @Test
    void storesHearOfOneDateOnce() {
        Holiday holiday = holiday("2027-03-08", true);
        assertThat(holiday.markNotified(LocalDate.parse("2027-03-08"))).isTrue();
        assertThat(holiday.markNotified(LocalDate.parse("2027-03-08"))).isFalse();
        assertThat(holiday.markNotified(LocalDate.parse("2028-03-08"))).isTrue();
    }
}
