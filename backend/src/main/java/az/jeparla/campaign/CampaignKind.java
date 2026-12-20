package az.jeparla.campaign;

/** DAILY_DECREASE: the discount grows by its value every day; SPECIAL and HOLIDAY: the same discount every day. */
public enum CampaignKind {
    DAILY_DECREASE,
    SPECIAL,
    HOLIDAY
}
