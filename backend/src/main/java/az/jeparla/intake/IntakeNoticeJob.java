package az.jeparla.intake;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import net.javacrumbs.shedlock.core.ClockProvider;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Sends the admin notices that came too soon after the store's last one (#425): the seller may not upload anything
 * more, so nothing else would send them. Runs from cron ({@code jeparla.intake-notices.cron}) under the ShedLock lock
 * {@value #LOCK_NAME}; each store is a transaction of its own.
 */
@Service
public class IntakeNoticeJob {

    public static final String LOCK_NAME = "intake-notices";
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(10);

    private static final Logger log = LoggerFactory.getLogger(IntakeNoticeJob.class);

    private final IntakeStore intake;
    private final IntakeService service;
    private final LockingTaskExecutor locks;
    private final Clock clock;

    public IntakeNoticeJob(IntakeStore intake, IntakeService service, LockingTaskExecutor locks, Clock clock) {
        this.intake = intake;
        this.service = service;
        this.locks = locks;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.intake-notices.cron:0 */10 * * * *}")
    void scheduled() {
        Runnable run = () -> run(clock.instant());
        locks.executeWithLock(run,
                new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR, Duration.ZERO));
    }

    /** One run at {@code now}, without the lock (tests); returns the number of stores the admins were told about. */
    public int run(Instant now) {
        int told = 0;
        for (Long storeId : intake.adminNoticesDue(now.minus(IntakeService.ADMIN_NOTICE_GAP))) {
            try {
                if (service.tellAdminsLater(storeId, now)) {
                    told++;
                }
            } catch (RuntimeException e) {
                // The other stores must not wait for this one; the next run tries it again.
                log.warn("Intake notice of store {} failed: {}", storeId, e.toString());
            }
        }
        return told;
    }
}
