package az.jeparla.plan;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.store.StorePlan;
import az.jeparla.store.StorePlanPeriod;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class StorePlanPeriodTests {

    @Test
    void theFreeStartIsOneCalendarMonth() {
        StorePlanPeriod period = StorePlanPeriod.freeStart(LocalDate.of(2026, 12, 15));
        assertThat(period.getPlan()).isEqualTo(StorePlan.FREE);
        assertThat(period.getEndsOn()).isEqualTo(LocalDate.of(2027, 1, 15));
        assertThat(StorePlanPeriod.freeStart(LocalDate.of(2027, 1, 31)).getEndsOn())
                .isEqualTo(LocalDate.of(2027, 2, 28));
    }

    @Test
    void aRequestKeepsThePeriod() {
        Instant now = Instant.parse("2026-12-15T10:00:00Z");
        StorePlanPeriod period = StorePlanPeriod.freeStart(LocalDate.of(2026, 12, 15)).requested(now);
        assertThat(period.getPlan()).isEqualTo(StorePlan.FREE);
        assertThat(period.getEndsOn()).isEqualTo(LocalDate.of(2027, 1, 15));
        assertThat(period.getRequestedAt()).isEqualTo(now);
    }
}
