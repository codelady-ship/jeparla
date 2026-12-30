-- Skin mask of an AI model photo of a prepared store page (#742): the same columns and rules as product_images (V116),
-- so its product page has the skin tone slider too. The worker finds the photos itself, old ones included.

ALTER TABLE sample_images
    ADD COLUMN skin_mask_key   TEXT,
    ADD COLUMN skin_checked_at TIMESTAMPTZ,
    ADD COLUMN skin_attempts   INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN skin_next_at    TIMESTAMPTZ,
    ADD CONSTRAINT sample_images_skin_mask_key UNIQUE (skin_mask_key),
    ADD CONSTRAINT sample_images_skin_mask_ai CHECK (skin_mask_key IS NULL OR ai_generated),
    ADD CONSTRAINT sample_images_skin_mask_checked CHECK (skin_mask_key IS NULL OR skin_checked_at IS NOT NULL),
    ADD CONSTRAINT sample_images_skin_attempts CHECK (skin_attempts >= 0);

CREATE INDEX sample_images_skin_queue_idx ON sample_images (id) WHERE ai_generated AND skin_checked_at IS NULL;
