package az.jeparla.pricealert;

import az.jeparla.campaign.HolidayNotices;
import az.jeparla.campaign.dto.HolidayDto;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import net.javacrumbs.shedlock.core.ClockProvider;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import net.javacrumbs.shedlock.core.LockingTaskExecutor.TaskResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Sends the notices of campaigns (#360) from cron ({@code jeparla.campaign-notices.cron}, hourly in the day) under the
 * ShedLock lock {@value #LOCK_NAME}: coming holidays to the stores, a discount's last day to the buyers. Each holiday
 * and campaign is its own transaction: one that fails is logged and tried again in an hour.
 */
@Service
public class CampaignNoticeJob {

    public static final String LOCK_NAME = "campaign-notices";
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(10);

    private static final Logger log = LoggerFactory.getLogger(CampaignNoticeJob.class);

    /** How many stores and buyers one run told. */
    record Result(int stores, int buyers) {
    }

    private final HolidayNotices holidays;
    private final CampaignEndNotices ends;
    private final LockingTaskExecutor locks;
    private final Clock clock;

    public CampaignNoticeJob(HolidayNotices holidays, CampaignEndNotices ends, LockingTaskExecutor locks,
            Clock clock) {
        this.holidays = holidays;
        this.ends = ends;
        this.locks = locks;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.campaign-notices.cron:0 35 9-20 * * *}", zone = "Asia/Baku")
    void scheduled() {
        runLocked().filter(result -> result.stores() + result.buyers() > 0).ifPresent(result -> log.info(
                "Campaign notices: {} stores about a holiday, {} buyers about a last day", result.stores(),
                result.buyers()));
    }

    /** One run under the lock; empty when another instance holds it. */
    Optional<Result> runLocked() {
        LockConfiguration lock = new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR, Duration.ZERO);
        try {
            TaskResult<Result> result = locks.executeWithLock(() -> run(clock.instant()), lock);
            return result.wasExecuted() ? Optional.ofNullable(result.getResult()) : Optional.empty();
        } catch (RuntimeException | Error e) {
            throw e;
        } catch (Throwable e) {
            throw new IllegalStateException("Campaign notice job failed", e);
        }
    }

    /** One run at {@code now}, without the lock (tests). */
    Result run(Instant now) {
        LocalDate today = LocalDate.ofInstant(now, PriceDropJob.ZONE);
        int stores = 0;
        for (HolidayDto holiday : holidays.due(today)) {
            try {
                stores += holidays.send(holiday);
            } catch (RuntimeException e) {
                log.warn("Notice about holiday {} failed", holiday.id(), e);
            }
        }
        int buyers = 0;
        for (Long campaign : ends.due(today)) {
            try {
                buyers += ends.send(campaign, today, now);
            } catch (RuntimeException e) {
                log.warn("Notice about the last day of campaign {} failed", campaign, e);
            }
        }
        return new Result(stores, buyers);
    }
}
