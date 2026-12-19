-- A 15 second clip made from every product photo: a virtual camera moves slowly around the item.
--
-- The API renders it on its own CPU (az.jeparla.clip); nothing is paid and nothing leaves the server. A photo is
-- PENDING until a worker takes it, so photos that exist already get their clip too. The seller's own video
-- (products.video_*, V64) is separate and never replaced. Columns, not a table: the catalog reads the photos of a
-- product anyway, so showing the clip costs no extra query.

ALTER TABLE product_images
    ADD COLUMN clip_status     TEXT    NOT NULL DEFAULT 'PENDING',
    ADD COLUMN clip_attempts   INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN clip_started_at TIMESTAMPTZ,
    -- Object key in the public bucket; set exactly when the clip is ready.
    ADD COLUMN clip_key        TEXT,
    ADD COLUMN clip_size_bytes BIGINT,
    ADD CONSTRAINT product_images_clip_key_key UNIQUE (clip_key),
    ADD CONSTRAINT product_images_clip_status CHECK (clip_status IN ('PENDING', 'RUNNING', 'READY', 'FAILED')),
    ADD CONSTRAINT product_images_clip_attempts CHECK (clip_attempts >= 0),
    ADD CONSTRAINT product_images_clip_ready CHECK (
        (clip_status = 'READY') = (clip_key IS NOT NULL) AND (clip_key IS NULL) = (clip_size_bytes IS NULL)),
    ADD CONSTRAINT product_images_clip_size CHECK (clip_size_bytes > 0);

-- The worker's queue.
CREATE INDEX product_images_clip_queue_idx ON product_images (created_at)
    WHERE clip_status IN ('PENDING', 'RUNNING');
