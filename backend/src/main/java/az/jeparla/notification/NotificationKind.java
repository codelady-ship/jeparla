package az.jeparla.notification;

import java.util.Locale;

/**
 * What a notification is about. Title and body come from {@code notification.<kind>.title} and
 * {@code notification.<kind>.body} (lower case) in the message files, in az, en and ru. Bodies of the kinds that
 * ask the seller to contact support end with the support contact ({@link SupportProperties}).
 */
public enum NotificationKind {
    DOCUMENT_APPROVED(false),
    DOCUMENT_REJECTED(true),
    DOCUMENT_CHANGES_REQUESTED(true),
    PRODUCT_APPROVED(false),
    PRODUCT_RETURNED(true),
    PRODUCT_DEACTIVATED(true),
    STORE_APPROVED(false),
    STORE_REJECTED(true),
    STORE_BLOCKED(true),
    /** A second admin confirmed a suspected forged document: the store is hidden for review (#138, legal 2d). */
    STORE_SUSPENDED(true),
    SELLER_VERIFIED(false),
    SELLER_REJECTED(true),
    /** A buyer complaint about the seller's product or store was upheld by an admin (#40). */
    REPORT_RESOLVED(true),
    /** An AI Studio result (e.g. the on-model image made after the first photo, #121) waits for approval (#316). */
    AI_RESULT_READY(false),
    /** No clip could be made from a product photo (V78); the photo itself is kept. To the seller. */
    PHOTO_CLIP_FAILED(true),
    /** The same, to the admins. */
    ADMIN_PHOTO_CLIP_FAILED(false),
    /** The cheapest price of a product the buyer saved or put in the cart went down (#359). */
    PRICE_DROPPED(false),
    /** The cheapest price of a product reached the buyer's price target (#359). */
    PRICE_TARGET_REACHED(false),
    /** PRICE_DROPPED by the store's running campaign, below the lowest price of the last 30 days (#360). */
    PRICE_DISCOUNT_TODAY(false),
    /** The last day of a store's campaign on a product the buyer saved or put in the cart (#360); once a campaign. */
    PRICE_DISCOUNT_ENDS(false),
    /** To the seller, in-app only (#360): a holiday is a week away, a campaign can be planned. */
    HOLIDAY_COMING(false),
    /** The seller marked a product the buyer saved or put in the cart out of stock (#360). */
    PRODUCT_OUT_OF_STOCK(false),
    /** A product the buyer saved or put in the cart is in stock again (#360). */
    PRODUCT_BACK_IN_STOCK(false),
    /** A store the buyer likes (a product of it in the favourites) listed a new product (#365); once a day. */
    STORE_NEW_PRODUCT(false),
    /** To the admins: uploads of a store wait for them (catalog intake, V79); once per batch. */
    STORE_UPLOADS_ARRIVED(false),
    /** To the seller, once: the store has 30 original photos (catalog intake, V79). */
    CATALOG_PHOTOS_REACHED(false),
    /** For the admins, in-app only (#397): the plan period of a store ends within a week. */
    STORE_PLAN_ENDING(false),
    /** For the admins, in-app only (#397): the plan period of a store ended. */
    STORE_PLAN_ENDED(false),
    /** For the admins, in-app only (#397): a seller asked for the PREMIUM plan. */
    STORE_PLAN_REQUESTED(false),
    /** For the admins, in-app only (#646): somebody says a sample page is their store. */
    SAMPLE_OWNER_REQUESTED(false),
    /** For the admins, in-app only (#646): somebody wants a sample page removed. */
    SAMPLE_REMOVAL_REQUESTED(false),
    /** For the admins, in-app only (#646): a store used its link and took its sample page over. */
    SAMPLE_STORE_CLAIMED(false),
    /** To the admins (#633, {@link AdminNotices}): a new store application. */
    ADMIN_STORE_APPLIED(false),
    /** To the admins (#633): products of a store were sent to review. */
    ADMIN_PRODUCTS_SENT(false),
    /** To the admins (#633): returned products of a store were corrected and sent again. */
    ADMIN_PRODUCTS_RESENT(false),
    /** To the admins (#633): a store uploaded a document to check. */
    ADMIN_DOCUMENT_SENT(false),
    /** To the admins (#633): a seller wrote in the product chat (#632) for the first time. */
    ADMIN_CHAT_WRITTEN(false),
    /** To the admins (#641): somebody wrote to the team. */
    ADMIN_TEAM_CHAT(false),
    /** In-app only (#641): the team answered. */
    TEAM_CHAT_ANSWERED(false);

    private final boolean supportContact;

    NotificationKind(boolean supportContact) {
        this.supportContact = supportContact;
    }

    /** Prefix of the message keys, e.g. {@code notification.document_rejected}. */
    public String messageKey() {
        return "notification." + name().toLowerCase(Locale.ROOT);
    }

    /**
     * A notice for a buyer about prices, stock and stores (#359, #360, #365): its email links to the page, ends with a one-click
     * unsubscribe link, counts towards the daily email cap, and it is also sent by browser push.
     */
    public boolean buyerNotice() {
        return switch (this) {
            case PRICE_DROPPED, PRICE_TARGET_REACHED, PRICE_DISCOUNT_TODAY, PRICE_DISCOUNT_ENDS,
                    PRODUCT_OUT_OF_STOCK, PRODUCT_BACK_IN_STOCK, STORE_NEW_PRODUCT -> true;
            default -> false;
        };
    }

    /** Where an admin acts on a notice about a store (#633) or a conversation (#641); null for every other kind. */
    String adminLink(long id) {
        return switch (this) {
            case ADMIN_STORE_APPLIED -> "/admin/stores?status=PENDING";
            case ADMIN_PRODUCTS_SENT, ADMIN_PRODUCTS_RESENT -> "/admin/intake/" + id;
            case ADMIN_DOCUMENT_SENT -> "/admin/verification";
            case ADMIN_CHAT_WRITTEN -> "/admin/chats/" + id;
            case ADMIN_TEAM_CHAT -> "/admin/chats/team/" + id;
            default -> null;
        };
    }

    /** Whether the notice is about work that an admin decides and that can be done. */
    public boolean adminTask() {
        return switch (this) {
            case ADMIN_STORE_APPLIED, ADMIN_PRODUCTS_SENT, ADMIN_PRODUCTS_RESENT, ADMIN_DOCUMENT_SENT,
                    ADMIN_TEAM_CHAT -> true;
            default -> false;
        };
    }

    /** Whether the body ends with the support contact (the text asks the seller to contact support). */
    public boolean supportContact() {
        return supportContact;
    }
}
