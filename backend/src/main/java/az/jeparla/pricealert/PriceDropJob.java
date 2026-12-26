package az.jeparla.pricealert;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Optional;
import net.javacrumbs.shedlock.core.ClockProvider;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import net.javacrumbs.shedlock.core.LockingTaskExecutor.TaskResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The price-drop job (#359): first the waiting price targets, then the drops of
 * a day with a stock notice (#428), then the new {@code price_history} rows
 * ({@link PriceDropService}). Runs from cron ({@code jeparla.price-drops.cron}, hourly) under the ShedLock lock
 * {@value #LOCK_NAME}, so it runs on one instance at a time. Each batch is one transaction with its watermark
 * ({@code job_watermarks}), so a restart or a failed batch never sends a notice twice.
 *
 * <p>Quiet hours (#381): between {@link #QUIET_FROM} and {@link #QUIET_UNTIL} in Baku a run does nothing. The
 * changes of the night (a campaign starts its day at 00:05) wait for the first run of the morning.
 */
@Service
public class PriceDropJob {

    public static final String LOCK_NAME = "price-drops";
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(30);
    private static final int MAX_BATCHES = 40;

    static final ZoneId ZONE = ZoneId.of("Asia/Baku");
    static final LocalTime QUIET_FROM = LocalTime.of(22, 0);
    static final LocalTime QUIET_UNTIL = LocalTime.of(9, 0);

    private static final Logger log = LoggerFactory.getLogger(PriceDropJob.class);

    /** What one run did. */
    public record Result(int historyRows, int dropNotices, int targetNotices) {
    }

    private final PriceDropService drops;
    private final TransactionTemplate tx;
    private final LockingTaskExecutor locks;
    private final Clock clock;

    public PriceDropJob(PriceDropService drops, TransactionTemplate tx, LockingTaskExecutor locks, Clock clock) {
        this.drops = drops;
        this.tx = tx;
        this.locks = locks;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.price-drops.cron:0 25 * * * *}", zone = "${jeparla.price-drops.zone:Asia/Baku}")
    void scheduled() {
        runLocked().ifPresent(result -> {
            if (result.dropNotices() + result.targetNotices() > 0) {
                log.info("Price drops: {} history rows, {} drop notices, {} target notices", result.historyRows(),
                        result.dropNotices(), result.targetNotices());
            }
        });
    }

    /** One run under the lock; empty when another instance holds it. */
    public Optional<Result> runLocked() {
        LockConfiguration lock = new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR,
                Duration.ZERO);
        try {
            TaskResult<Result> result = locks.executeWithLock(() -> runUnlessQuiet(clock.instant()), lock);
            return result.wasExecuted() ? Optional.ofNullable(result.getResult()) : Optional.empty();
        } catch (RuntimeException | Error e) {
            throw e;
        } catch (Throwable e) {
            throw new IllegalStateException("Price-drop job failed", e);
        }
    }

    static boolean isQuiet(Instant now) {
        LocalTime time = LocalTime.ofInstant(now, ZONE);
        return !time.isBefore(QUIET_FROM) || time.isBefore(QUIET_UNTIL);
    }

    /** {@link #run}, or nothing in the quiet hours. */
    Result runUnlessQuiet(Instant now) {
        return isQuiet(now) ? new Result(0, 0, 0) : run(now);
    }

    /** One run at {@code now}, without the lock and the quiet hours (tests). */
    Result run(Instant now) {
        int targetNotices = 0;
        long afterId = 0;
        for (int batch = 0; batch < MAX_BATCHES; batch++) {
            long from = afterId;
            PriceDropService.BatchResult result = tx.execute(status -> drops.targetBatch(from, now));
            targetNotices += result.notified();
            afterId = result.lastId();
            if (!result.more()) {
                break;
            }
        }
        int rows = 0;
        int dropNotices = 0;
        for (int batch = 0; batch < MAX_BATCHES; batch++) {
            PriceDropService.BatchResult result = tx.execute(status -> drops.waitingBatch(now));
            dropNotices += result.notified();
            if (!result.more()) {
                break;
            }
        }
        for (int batch = 0; batch < MAX_BATCHES; batch++) {
            PriceDropService.BatchResult result = tx.execute(status -> drops.dropBatch(now));
            rows += result.rows();
            dropNotices += result.notified();
            if (!result.more()) {
                break;
            }
        }
        return new Result(rows, dropNotices, targetNotices);
    }
}
