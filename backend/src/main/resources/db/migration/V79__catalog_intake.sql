-- Catalog intake: a store's uploads reach the admins, who prepare them within 24 hours.
--
-- 1. products.review_requested_at: the seller of a store that is still being checked sent the product to review.
--    The product stays a private DRAFT; when the store is approved and its seller verified it goes to IN_REVIEW with
--    this time. Null for every other product.
-- 2. store_intakes: one row per store that uploaded something. What waits is never stored, it is read from products,
--    product_images and product_drafts; the row only remembers what was said and done:
--      batch_started_at    the store went from "nothing waits" to "something waits"
--      admins_notified_at  the last notice to the admins; one per batch, at most one an hour per store
--      photo_notice_at     the one notice to the seller that the store reached 30 original photos
--      photos_done_at/_by  an admin prepared the single photos (product_drafts) uploaded until then
--
-- The runtime role gets its grants on the new table from the default privileges (V16).

ALTER TABLE products
    ADD COLUMN review_requested_at TIMESTAMPTZ;

CREATE TABLE store_intakes
(
    store_id           BIGINT PRIMARY KEY REFERENCES stores (id) ON DELETE CASCADE,
    batch_started_at   TIMESTAMPTZ,
    admins_notified_at TIMESTAMPTZ,
    photo_notice_at    TIMESTAMPTZ,
    photos_done_at     TIMESTAMPTZ,
    photos_done_by     BIGINT REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT store_intakes_photos_done CHECK (photos_done_by IS NULL OR photos_done_at IS NOT NULL)
);
