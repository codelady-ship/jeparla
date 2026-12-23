package az.jeparla.pricealert;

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
 * Sends the store news that waits (#534): products published in the quiet hours ({@link PriceDropJob#isQuiet}), and
 * those whose notices failed right after the approval. Cron {@code jeparla.store-news.cron}, hourly, under the ShedLock
 * lock {@value #LOCK_NAME}. Each product is a transaction of its own with its queue row ({@link StoreNewsNotifier}).
 */
@Service
public class StoreNewsJob {

    public static final String LOCK_NAME = "store-news";
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(30);
    /** Products of one run, oldest first; the rest wait for the next one. */
    static final int BATCH = 500;
    /** A product still waiting after this time is no longer news (the API was down, or its notices keep failing). */
    static final Duration MAX_AGE = Duration.ofDays(3);

    private static final Logger log = LoggerFactory.getLogger(StoreNewsJob.class);

    private final StoreNewsStore store;
    private final StoreNewsNotifier notifier;
    private final LockingTaskExecutor locks;
    private final Clock clock;

    public StoreNewsJob(StoreNewsStore store, StoreNewsNotifier notifier, LockingTaskExecutor locks, Clock clock) {
        this.store = store;
        this.notifier = notifier;
        this.locks = locks;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.store-news.cron:0 15 * * * *}", zone = "Asia/Baku")
    void scheduled() {
        Runnable run = () -> runUnlessQuiet(clock.instant());
        locks.executeWithLock(run,
                new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR, Duration.ZERO));
    }

    /** One run at {@code now}, or nothing in the quiet hours; returns the number of notices. */
    int runUnlessQuiet(Instant now) {
        if (PriceDropJob.isQuiet(now)) {
            return 0;
        }
        int dropped = store.dropQueuedBefore(now.minus(MAX_AGE));
        if (dropped > 0) {
            log.warn("Store news: {} products waited too long and are not announced", dropped);
        }
        int told = 0;
        for (StoreNewsStore.Queued queued : store.queued(BATCH)) {
            told += notifier.deliver(queued.productId(), queued.storeId(), now);
        }
        return told;
    }
}
