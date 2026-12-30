package az.jeparla.common.ratelimit;

import java.time.Duration;

/**
 * Rate-limit policies (PLAN 5.13). Defaults here; {@code jeparla.rate-limit.policies.<id>} overrides
 * them, e.g. {@code jeparla.rate-limit.policies.login-ip.limit=10}.
 */
public enum RateLimitPolicy {

    /** Login attempts from one IP address (password guessing over many accounts). */
    LOGIN_IP("login-ip", 20, Duration.ofMinutes(5)),
    /**
     * Failed logins for one email or phone from one IP address (guessing one account). Over the
     * limit that address gets 429 for this account before the password is checked; a successful
     * login clears it. Other addresses, including the owner's, are not affected.
     */
    LOGIN_ACCOUNT_IP("login-account-ip", 5, Duration.ofMinutes(15)),
    /**
     * Failed logins for one email or phone from all addresses (distributed guessing). Only failures
     * count, so nobody can lock an account by sending requests. Over the limit the account is under
     * attack: it can still sign in from a {@link #LOGIN_KNOWN_ADDRESS known address}, any other
     * address gets 429 before the password is checked until the window ends.
     */
    LOGIN_ACCOUNT("login-account", 50, Duration.ofHours(1)),
    /**
     * Addresses an account signed in from successfully (marker per account and address, the limit
     * is unused). They keep working while the account is under attack ({@link #LOGIN_ACCOUNT}).
     */
    LOGIN_KNOWN_ADDRESS("login-known-address", 1, Duration.ofDays(30)),
    /** Sign-ups from one IP address. */
    REGISTER_IP("register-ip", 10, Duration.ofHours(1)),
    /** Sign-up attempts with one email or phone (probing which ones exist). */
    REGISTER_ACCOUNT("register-account", 5, Duration.ofHours(1)),
    /** "Forgot password" requests from one IP address (#131). */
    PASSWORD_FORGOT_IP("password-forgot-ip", 10, Duration.ofHours(1)),
    /**
     * "Forgot password" requests for one email address (#131), whether the account exists or not. Over the limit
     * the answer stays the same 202, but no email is written: a stranger cannot flood someone's inbox.
     */
    PASSWORD_FORGOT_ACCOUNT("password-forgot-account", 3, Duration.ofHours(1)),
    /** New passwords set with a reset link from one IP address (#131); the token itself is 256 random bits. */
    PASSWORD_RESET_IP("password-reset-ip", 20, Duration.ofHours(1)),
    /** Email verification links opened from one IP address (#131). */
    EMAIL_VERIFY_IP("email-verify-ip", 30, Duration.ofHours(1)),
    /** Verification emails one signed-in account asks to be sent again (#131). */
    EMAIL_VERIFICATION_ACCOUNT("email-verification-account", 3, Duration.ofHours(1)),
    /** Token refreshes from one IP address. */
    REFRESH_IP("refresh-ip", 60, Duration.ofMinutes(5)),
    /** Previews of a price rule for many products by one seller account (#360): each reads up to 100 products. */
    PRICING_PREVIEW_ACCOUNT("pricing-preview-account", 30, Duration.ofMinutes(1)),
    /** Price rules set on many products by one seller account (#360): up to 100 products each, price history is kept. */
    PRICING_CHANGE_ACCOUNT("pricing-change-account", 60, Duration.ofHours(1)),
    /** Product reports from one IP address (used by the report endpoint, #37). */
    REPORT_IP("report-ip", 10, Duration.ofHours(1)),
    /** Product reports by one account (#37). */
    REPORT_ACCOUNT("report-account", 5, Duration.ofHours(1)),
    /**
     * WhatsApp contact clicks counted from one IP address (#37). Clicks over the limit are not counted
     * (no error), so the statistics cannot be inflated by a script.
     */
    CONTACT_IP("contact-ip", 60, Duration.ofHours(1)),
    /**
     * Shared-link visits counted from one IP address over all stores (#100). Visits over the limit are not
     * counted (no error), so a script cannot inflate a store's referral statistics.
     */
    REFERRAL_IP("referral-ip", 30, Duration.ofHours(1)),
    /**
     * One counted visit per IP address, store and source in the window (#100): reloading the page or opening the
     * link again is the same visit. The limit stays 1; only the window is meant to be configured.
     */
    REFERRAL_VISIT("referral-visit", 1, Duration.ofMinutes(30)),
    /** New share links asked for by one seller account (#100): every one breaks the printed QR codes. */
    SHARE_REGENERATE_ACCOUNT("share-regenerate-account", 5, Duration.ofDays(1)),
    /**
     * Searches and suggestions from one IP address (#38, PLAN 5.13): generous for people typing in
     * the header box (also behind a shared mobile carrier address), but a script cannot run ranked
     * queries without limit. CDN hits never reach the API, so they are not counted.
     */
    SEARCH_IP("search-ip", 300, Duration.ofMinutes(1)),
    /**
     * Searches by photo from one IP address (#163): each one runs the embedding model on the API CPU, so the
     * limit is far below the text search.
     */
    IMAGE_SEARCH_IP("image-search-ip", 30, Duration.ofMinutes(10)),
    /** Searches by photo of one signed-in account (#163), on top of the IP limit. */
    IMAGE_SEARCH_ACCOUNT("image-search-account", 60, Duration.ofHours(1)),
    /**
     * Presigned photo uploads asked for by one seller account (#154): every presign lets the browser
     * write up to 15 MB, so a script cannot fill the storage. The 8-photo limit per product and the
     * daily limit per store apply as well.
     */
    IMAGE_UPLOAD_ACCOUNT("image-upload-account", 60, Duration.ofHours(1)),
    /**
     * Catalog PDF uploads by one seller account (#129): reading a PDF of up to 20 MB and 30 pages costs memory and
     * CPU on the server, so a seller gets a few per hour, enough to try again after splitting a catalog.
     */
    CATALOG_PDF_ACCOUNT("catalog-pdf-account", 5, Duration.ofHours(1)),
    /**
     * Texts kept with photo drafts by one seller account (#611): the chat saves each open product after a change.
     * Every text of up to 4000 characters is read by the suggestion patterns, so a script cannot keep the CPU busy.
     */
    DRAFT_TEXT_ACCOUNT("draft-text-account", 120, Duration.ofMinutes(1)),
    /**
     * Saves of the product chat by one seller account (#632): one goes out at most every second while the seller
     * writes. Each may carry 50 messages; a daily limit per store applies as well.
     */
    CHAT_SYNC_ACCOUNT("chat-sync-account", 120, Duration.ofMinutes(1)),
    /**
     * Product spreadsheet imports by one seller account (#109): each creates up to 200 DRAFT products, so a day
     * allows a few thousand, more than any seller moving a catalog needs, and a script cannot fill the database.
     */
    PRODUCT_IMPORT_ACCOUNT("product-import-account", 20, Duration.ofDays(1)),
    /**
     * Products created one by one by one seller account (#460): a seller fills a form for each, larger catalogs go through
     * the import. Each writes product and variant rows and an audit row, which is kept, so a script cannot fill the
     * database around the import limit.
     */
    PRODUCT_CREATE_ACCOUNT("product-create-account", 120, Duration.ofHours(1)),
    /**
     * Presigned verification document uploads asked for by one seller account (#40): each lets the browser write
     * up to 10 MB into the private bucket. The open and daily limits per store apply as well.
     */
    DOCUMENT_UPLOAD_ACCOUNT("document-upload-account", 20, Duration.ofHours(1)),
    /**
     * AI Studio job requests and retries of one seller account (#55, PLAN 5.13): each may cost money at the
     * provider. The daily quota per store and the monthly cost limit apply as well.
     */
    AI_JOB_ACCOUNT("ai-job-account", 30, Duration.ofHours(1)),
    /**
     * Campaign previews of one seller account (#360): each prices every variant on every day of the campaign.
     */
    CAMPAIGN_PREVIEW_ACCOUNT("campaign-preview-account", 30, Duration.ofMinutes(1)),
    /**
     * Campaigns created, paused or resumed by one seller account (#360): each may reprice up to 1000 variants under
     * the store's row lock and writes a price history row, which is kept, for every one.
     */
    CAMPAIGN_CHANGE_ACCOUNT("campaign-change-account", 30, Duration.ofHours(1)),
    /** Promo codes asked for or confirmed by one customer account (#399): each tries a phone number or a store. */
    PROMO_CUSTOMER_ACCOUNT("promo-customer-account", 10, Duration.ofHours(1)),
    /** Promo codes entered by one seller account (#399): stops guessing codes. */
    PROMO_ENTER_ACCOUNT("promo-enter-account", 60, Duration.ofHours(1)),
    /**
     * Changes of existing products by one seller account (#388): fields, status, variants, photos, video and metal
     * pair share the counter. Each waits for the store's row lock with a pool connection. Saving the product form
     * makes about 25 of them at most, so a seller who works fast never gets here.
     */
    PRODUCT_CHANGE_ACCOUNT("product-change-account", 120, Duration.ofMinutes(1)),
    /**
     * Bulk status and bulk price changes of one seller account (#388), up to 100 products each: 6000 products an
     * hour, while a script cannot grow the price history, which is kept, without limit.
     */
    PRODUCT_BULK_ACCOUNT("product-bulk-account", 60, Duration.ofHours(1)),
    /**
     * Changes of the own store by one seller account (#413): profile, seller code, promo discount, AI models,
     * posts and confirmed documents share the counter. Posts and documents hold the store's row lock and a pool
     * connection while the files are checked, and each change writes an audit row, which is kept.
     */
    STORE_CHANGE_ACCOUNT("store-change-account", 60, Duration.ofMinutes(10)),
    /** Rows a seller writes in the own books (#362); a month written in one go fits, a script does not. */
    CRM_CHANGE_ACCOUNT("crm-change-account", 300, Duration.ofHours(1)),
    /**
     * Requests for the PREMIUM plan by one seller account (#397): each waits for the store's row lock with a pool
     * connection, also when a request is already open. A seller needs one.
     */
    PLAN_REQUEST_ACCOUNT("plan-request-account", 10, Duration.ofHours(1)),
    /**
     * Self-service account deletions tried by one signed-in account (#249): each checks the password, so this
     * stops a left-open session from being used to guess it.
     */
    ACCOUNT_DELETE_ACCOUNT("account-delete-account", 5, Duration.ofHours(1)),
    /**
     * Sample pages read from one IP address (#657): every page is built anew. The site keeps the answer and reads it from
     * its own address, so the limit is far above what one visitor opens.
     */
    SAMPLE_PAGE_IP("sample-page-ip", 600, Duration.ofMinutes(1)),
    /** "This is my store" and "remove this page" from one IP address (#646): each tells the admins. */
    SAMPLE_REQUEST_IP("sample-request-ip", 5, Duration.ofHours(1)),
    /** Take-over links opened from one IP address (#646). A token cannot be guessed; this keeps a script off. */
    SAMPLE_LINK_IP("sample-link-ip", 30, Duration.ofMinutes(10)),
    /** Conversations with the team started by guests from one IP address (#641): each tells the admins. */
    TEAM_CHAT_START_IP("team-chat-start-ip", 5, Duration.ofHours(1)),
    /** Messages of one writer to the team (#641): more than a person types, too few for a script to fill anything. */
    TEAM_CHAT_SEND("team-chat-send", 40, Duration.ofHours(1)),
    /** Password changes tried by one signed-in account (#491), for the same reason as the deletions. */
    PASSWORD_CHANGE_ACCOUNT("password-change-account", 5, Duration.ofHours(1));

    private final String id;
    private final int defaultLimit;
    private final Duration defaultWindow;

    RateLimitPolicy(String id, int defaultLimit, Duration defaultWindow) {
        this.id = id;
        this.defaultLimit = defaultLimit;
        this.defaultWindow = defaultWindow;
    }

    /** Configuration key and Redis key prefix. */
    public String id() {
        return id;
    }

    public int defaultLimit() {
        return defaultLimit;
    }

    public Duration defaultWindow() {
        return defaultWindow;
    }
}
