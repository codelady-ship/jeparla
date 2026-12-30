package az.jeparla.sample;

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
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Keeps no more of the sample pages than needed (#657): deletes the files whose deletion did not work the first time, and
 * a page {@link #KEEP_TAKEN_OVER} after its store took it over and was approved (or was deleted). A page whose store waits
 * for a decision or was refused is still the public one, so it stays; so does one with a product the store has not
 * finished (#699). Every 30 minutes, ShedLock lock {@value #LOCK_NAME},
 * idempotent.
 */
@Service
public class SampleCleanupJob {

    public static final String LOCK_NAME = "sample-cleanup";
    /** The privacy policy promises it ("How long we keep data"). */
    static final Duration KEEP_TAKEN_OVER = Duration.ofDays(90);
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(15);

    private static final Logger log = LoggerFactory.getLogger(SampleCleanupJob.class);

    /** What one run did. */
    public record Result(int pages, int files, int failed) {
    }

    private final SampleStores samples;
    private final SampleRemoval removal;
    private final SampleFileDeletions deletions;
    private final LockingTaskExecutor locks;
    private final TransactionTemplate tx;
    private final Clock clock;

    SampleCleanupJob(SampleStores samples, SampleRemoval removal, SampleFileDeletions deletions,
            LockingTaskExecutor locks, TransactionTemplate tx, Clock clock) {
        this.samples = samples;
        this.removal = removal;
        this.deletions = deletions;
        this.locks = locks;
        this.tx = tx;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.samples.cleanup-cron:0 17/30 * * * *}")
    void scheduled() {
        locks.executeWithLock((Runnable) () -> {
            Result result = run();
            if (result.pages() + result.files() + result.failed() > 0) {
                log.info("Sample cleanup: {} pages and {} files deleted, {} files failed", result.pages(),
                        result.files(), result.failed());
            }
        }, new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR, Duration.ZERO));
    }

    Result run() {
        Instant before = clock.instant().minus(KEEP_TAKEN_OVER);
        int pages = 0;
        for (long id : samples.overSince(before)) {
            Boolean removed = tx.execute(status -> samples.lock(id).filter(row -> samples.isOverSince(id, before))
                    .map(row -> {
                        removal.remove(row);
                        return true;
                    }).orElse(false));
            if (Boolean.TRUE.equals(removed)) {
                pages++;
            }
        }
        int files = 0;
        int failed = 0;
        for (String key : deletions.due()) {
            if (deletions.delete(key)) {
                files++;
            } else {
                failed++;
            }
        }
        return new Result(pages, files, failed);
    }
}
