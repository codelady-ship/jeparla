package az.jeparla.plan;

import az.jeparla.store.StorePlanPeriod;
import java.time.Clock;
import java.time.Duration;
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
 * Sends the due {@link StorePlanNotices} (#397) from cron ({@code jeparla.store-plans.cron}, hourly in the day) under
 * the ShedLock lock {@value #LOCK_NAME}. Each store is its own transaction: one that fails is logged and tried again in
 * an hour, the others are sent.
 */
@Service
public class StorePlanNoticeJob {

    public static final String LOCK_NAME = "store-plan-notices";
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(10);

    private static final Logger log = LoggerFactory.getLogger(StorePlanNoticeJob.class);

    private final StorePlanNotices notices;
    private final LockingTaskExecutor locks;
    private final Clock clock;

    public StorePlanNoticeJob(StorePlanNotices notices, LockingTaskExecutor locks, Clock clock) {
        this.notices = notices;
        this.locks = locks;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.store-plans.cron:0 10 9-20 * * *}", zone = "Asia/Baku")
    void scheduled() {
        runLocked().filter(sent -> sent > 0).ifPresent(sent -> log.info("Store plan notices: {} stores", sent));
    }

    /** One run under the lock: how many stores the admins were told about; empty when another instance holds it. */
    Optional<Integer> runLocked() {
        LockConfiguration lock = new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR, Duration.ZERO);
        try {
            TaskResult<Integer> result = locks.executeWithLock(
                    () -> run(LocalDate.ofInstant(clock.instant(), StorePlanPeriod.ZONE)), lock);
            return result.wasExecuted() ? Optional.ofNullable(result.getResult()) : Optional.empty();
        } catch (RuntimeException | Error e) {
            throw e;
        } catch (Throwable e) {
            throw new IllegalStateException("Store plan notice job failed", e);
        }
    }

    /** One run on {@code today}, without the lock (tests). */
    int run(LocalDate today) {
        int sent = 0;
        for (StorePlanNotices.Due due : notices.due(today)) {
            try {
                if (notices.send(due)) {
                    sent++;
                }
            } catch (RuntimeException e) {
                log.warn("Store plan notice of store {} failed", due.storeId(), e);
            }
        }
        return sent;
    }
}
