-- One 15 second clip per product (#516), made from its photos after an admin approved it: the seller's original,
-- then the studio image, then the on-model image. It replaces the clip per photo of V78.
--
-- The API still renders it on its own CPU (az.jeparla.clip); nothing is paid and nothing leaves the server. The
-- worker finds the products itself: APPROVED, without an uploaded video (products.video_*, V64), and with other
-- photos than the ones their clip was made from. Columns, not a table: the catalog reads the product anyway.

ALTER TABLE products
    ADD COLUMN clip_status       TEXT    NOT NULL DEFAULT 'PENDING',
    -- The photos of the last attempt, in the order they are shown; other photos mean a new clip.
    ADD COLUMN clip_image_ids    BIGINT[],
    ADD COLUMN clip_attempts     INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN clip_started_at   TIMESTAMPTZ,
    -- Not tried again before this time.
    ADD COLUMN clip_next_at      TIMESTAMPTZ,
    -- Object key in the public bucket. Kept while a newer clip is made.
    ADD COLUMN clip_key          TEXT,
    ADD COLUMN clip_size_bytes   BIGINT,
    ADD COLUMN clip_ai_generated BOOLEAN,
    ADD CONSTRAINT products_clip_key_key UNIQUE (clip_key),
    ADD CONSTRAINT products_clip_status CHECK (clip_status IN ('PENDING', 'RUNNING', 'READY', 'FAILED')),
    ADD CONSTRAINT products_clip_attempts CHECK (clip_attempts >= 0),
    ADD CONSTRAINT products_clip_all_or_none CHECK (
        (clip_key IS NULL) = (clip_size_bytes IS NULL) AND (clip_key IS NULL) = (clip_ai_generated IS NULL)),
    ADD CONSTRAINT products_clip_size CHECK (clip_size_bytes > 0);

-- product_images.clip_* (V78) is no longer written or shown. The columns stay so that the file of an old clip is
-- still deleted together with its photo.
DROP INDEX product_images_clip_queue_idx;
