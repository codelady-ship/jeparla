package az.jeparla.campaign;

/** Where a campaign is today; computed from its dates and the seller's pause, never stored. */
public enum CampaignStatus {
    SCHEDULED,
    RUNNING,
    PAUSED,
    ENDED
}
