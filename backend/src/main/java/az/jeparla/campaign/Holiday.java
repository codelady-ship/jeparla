package az.jeparla.campaign;

import az.jeparla.common.i18n.LocalizedText;
import az.jeparla.common.persistence.TimestampedEntity;
import jakarta.persistence.AttributeOverride;
import jakarta.persistence.AttributeOverrides;
import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.Optional;

/** A holiday stores are reminded of a week before (#360, V114). Hidden by the admin, never deleted. */
@Entity
@Table(name = "holidays")
public class Holiday extends TimestampedEntity {

    @Embedded
    @AttributeOverrides({
            @AttributeOverride(name = "az", column = @Column(name = "name_az", nullable = false)),
            @AttributeOverride(name = "en", column = @Column(name = "name_en", nullable = false)),
            @AttributeOverride(name = "ru", column = @Column(name = "name_ru", nullable = false))
    })
    private LocalizedText name;

    @Column(name = "day", nullable = false)
    private LocalDate day;

    @Column(name = "yearly", nullable = false)
    private boolean yearly;

    @Column(name = "active", nullable = false)
    private boolean active;

    /** The date the stores were told about last. */
    @Column(name = "notified_for")
    private LocalDate notifiedFor;

    protected Holiday() {
    }

    public Holiday(LocalizedText name, LocalDate day, boolean yearly, boolean active) {
        change(name, day, yearly, active);
    }

    public final void change(LocalizedText name, LocalDate day, boolean yearly, boolean active) {
        this.name = name;
        this.day = day;
        this.yearly = yearly;
        this.active = active;
    }

    /** The holiday's next date, {@code today} included; empty when it is over and does not come back every year. */
    public Optional<LocalDate> next(LocalDate today) {
        if (!day.isBefore(today)) {
            return Optional.of(day);
        }
        if (!yearly) {
            return Optional.empty();
        }
        LocalDate thisYear = day.withYear(today.getYear());
        return Optional.of(thisYear.isBefore(today) ? day.withYear(today.getYear() + 1) : thisYear);
    }

    /** False when the stores already know about {@code date}. */
    boolean markNotified(LocalDate date) {
        if (date.equals(notifiedFor)) {
            return false;
        }
        notifiedFor = date;
        return true;
    }

    public LocalizedText getName() {
        return name;
    }

    public LocalDate getDay() {
        return day;
    }

    public boolean isYearly() {
        return yearly;
    }

    public boolean isActive() {
        return active;
    }
}
