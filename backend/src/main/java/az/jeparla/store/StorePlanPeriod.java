package az.jeparla.store;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * The plan of a store and the day its period ends (#397, V77). A store starts {@link StorePlan#FREE} for
 * {@link #FREE_MONTHS} calendar month from its join day in Baku; after that only an admin changes it. An ended period
 * changes nothing for the store or its buyers.
 */
@Embeddable
public class StorePlanPeriod {

    public static final ZoneId ZONE = ZoneId.of("Asia/Baku");

    /** Length of the free start. V77 repeats it for rows written without the application. */
    public static final int FREE_MONTHS = 1;

    @Enumerated(EnumType.STRING)
    @Column(name = "plan", nullable = false)
    private StorePlan plan;

    @Column(name = "plan_ends_on", nullable = false)
    private LocalDate endsOn;

    /** When the seller asked for PREMIUM, while the request is open; null otherwise. */
    @Column(name = "plan_requested_at")
    private Instant requestedAt;

    protected StorePlanPeriod() {
    }

    /** A period without an open request. */
    public StorePlanPeriod(StorePlan plan, LocalDate endsOn) {
        this.plan = plan;
        this.endsOn = endsOn;
    }

    /** The free start of a store that joined on {@code joinedOn}; 31 January ends on the last day of February. */
    public static StorePlanPeriod freeStart(LocalDate joinedOn) {
        return new StorePlanPeriod(StorePlan.FREE, joinedOn.plusMonths(FREE_MONTHS));
    }

    /** The same period with an open PREMIUM request of the seller. */
    public StorePlanPeriod requested(Instant now) {
        StorePlanPeriod period = new StorePlanPeriod(plan, endsOn);
        period.requestedAt = now;
        return period;
    }

    public Instant getRequestedAt() {
        return requestedAt;
    }

    public StorePlan getPlan() {
        return plan;
    }

    public LocalDate getEndsOn() {
        return endsOn;
    }
}
