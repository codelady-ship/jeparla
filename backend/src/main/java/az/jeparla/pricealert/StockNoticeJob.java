package az.jeparla.pricealert;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.function.Supplier;
import net.javacrumbs.shedlock.core.ClockProvider;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The stock-notice job (#360): cron {@code jeparla.stock-notices.cron}, hourly, under the ShedLock lock
 * {@value #LOCK_NAME}. The same quiet hours as the price notices ({@link PriceDropJob#isQuiet}): changes of the night
 * wait in the queue for the first run of the morning. Each batch is one transaction with the queue rows it deletes, so
 * a restart sends nothing twice.
 *
 * <p>It runs shortly before {@link PriceDropJob}: a buyer gets one notice a day about a product, and a daily discount
 * must not push "out of stock" away day after day.
 */
@Service
public class StockNoticeJob {

    public static final String LOCK_NAME = "stock-notices";
    private static final Duration LOCK_AT_MOST_FOR = Duration.ofMinutes(30);
    private static final int MAX_BATCHES = 40;

    private static final Logger log = LoggerFactory.getLogger(StockNoticeJob.class);

    private final StockNoticeService notices;
    private final TransactionTemplate tx;
    private final LockingTaskExecutor locks;
    private final Clock clock;

    public StockNoticeJob(StockNoticeService notices, TransactionTemplate tx, LockingTaskExecutor locks, Clock clock) {
        this.notices = notices;
        this.tx = tx;
        this.locks = locks;
        this.clock = clock;
    }

    @Scheduled(cron = "${jeparla.stock-notices.cron:0 20 * * * *}", zone = "${jeparla.stock-notices.zone:Asia/Baku}")
    void scheduled() {
        Runnable run = () -> {
            int notified = runUnlessQuiet(clock.instant());
            if (notified > 0) {
                log.info("Stock notices: {} sent", notified);
            }
        };
        locks.executeWithLock(run,
                new LockConfiguration(ClockProvider.now(), LOCK_NAME, LOCK_AT_MOST_FOR, Duration.ZERO));
    }

    /** {@link #run}, or nothing in the quiet hours. */
    int runUnlessQuiet(Instant now) {
        return PriceDropJob.isQuiet(now) ? 0 : run(now);
    }

    /** One run at {@code now}, without the lock and the quiet hours (tests); returns the number of notices. */
    int run(Instant now) {
        return batches(() -> notices.pendingBatch(now)) + batches(() -> notices.changeBatch(now));
    }

    private int batches(Supplier<StockNoticeService.BatchResult> batch) {
        int notified = 0;
        for (int i = 0; i < MAX_BATCHES; i++) {
            StockNoticeService.BatchResult result = tx.execute(status -> batch.get());
            notified += result.notified();
            if (!result.more()) {
                break;
            }
        }
        return notified;
    }
}
