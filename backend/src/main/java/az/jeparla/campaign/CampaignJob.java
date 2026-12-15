package az.jeparla.campaign;

import az.jeparla.pricing.MetalPriceJob;
import az.jeparla.pricing.MetalPriceProperties;
import net.javacrumbs.shedlock.core.ClockProvider;
import net.javacrumbs.shedlock.core.LockConfiguration;
import net.javacrumbs.shedlock.core.LockingTaskExecutor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Moves campaign prices to the new day (#360): cron {@code jeparla.campaigns.cron}, hourly at minute 5, so the first
 * run is just after midnight in Baku and a missed one is made up within the hour. It shares the lock of
 * {@link MetalPriceJob}: the two never price the same variant at once, and when the lock is taken nothing is lost,
 * because that job refreshes the campaigns at its end.
 */
@Service
public class CampaignJob {

    private static final Logger log = LoggerFactory.getLogger(CampaignJob.class);

    private final CampaignRefresher refresher;
    private final LockingTaskExecutor locks;
    private final MetalPriceProperties properties;

    public CampaignJob(CampaignRefresher refresher, LockingTaskExecutor locks, MetalPriceProperties properties) {
        this.refresher = refresher;
        this.locks = locks;
        this.properties = properties;
    }

    @Scheduled(cron = "${jeparla.campaigns.cron:0 5 * * * *}", zone = "${jeparla.metal-prices.zone:Asia/Baku}")
    void scheduled() {
        locks.executeWithLock((Runnable) this::run, new LockConfiguration(ClockProvider.now(), MetalPriceJob.LOCK_NAME,
                properties.lockAtMostFor(), properties.lockAtLeastFor()));
    }

    void run() {
        CampaignRefresher.Result result = refresher.refreshAll();
        if (result.changed() + result.failed() > 0) {
            log.info("Campaign job: variants changed={} unchanged={} failed={}", result.changed(), result.unchanged(),
                    result.failed());
        }
    }
}
