package az.jeparla.campaign;

import az.jeparla.pricing.MetalPriceJob;
import az.jeparla.pricing.MetalPriceJob.Trigger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Moves campaign prices to the new day (#360): cron {@code jeparla.campaigns.cron}, hourly at minute 5, so the first
 * run is just after midnight in Baku and a missed one is made up within the hour.
 *
 * <p>Each run first applies the metal quotes in use ({@link MetalPriceJob#repriceLocked}, no fetch), which refreshes the
 * campaigns at its end. So a decision of an admin that found the job busy ({@code DEFERRED}) reaches the prices within
 * the hour, and the lock is free again as soon as the run is over (#380). When the metal job is running, only the
 * campaigns are refreshed here: both lock the variants they change, and an unchanged price writes nothing.
 */
@Service
public class CampaignJob {

    private static final Logger log = LoggerFactory.getLogger(CampaignJob.class);

    private final CampaignRefresher refresher;
    private final MetalPriceJob metalPrices;

    public CampaignJob(CampaignRefresher refresher, MetalPriceJob metalPrices) {
        this.refresher = refresher;
        this.metalPrices = metalPrices;
    }

    @Scheduled(cron = "${jeparla.campaigns.cron:0 5 * * * *}", zone = "${jeparla.metal-prices.zone:Asia/Baku}")
    void run() {
        if (metalPrices.repriceLocked(Trigger.INTERNAL).isPresent()) {
            return;
        }
        CampaignRefresher.Result result = refresher.refreshAll();
        log.info("Campaign job: the metal price job is running; variants changed={} unchanged={} failed={}",
                result.changed(), result.unchanged(), result.failed());
    }
}
