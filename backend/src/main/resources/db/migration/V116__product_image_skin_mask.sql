-- Skin mask of an AI model photo (#672): the buyer makes the model's skin lighter or darker on the product page.
--
-- The API measures the mask on its own CPU (az.jeparla.skin) and keeps it as a small picture beside the photo. The
-- worker finds the photos itself, old ones too: AI-made, of an APPROVED product, not looked at yet. A photo that is
-- not AI-made may show a real person, whose skin is never changed: it can have no mask.

ALTER TABLE product_images
    -- Object key in the public bucket; null when the photo shows no (or too little) skin.
    ADD COLUMN skin_mask_key   TEXT,
    -- When the photo was looked at; null: it waits.
    ADD COLUMN skin_checked_at TIMESTAMPTZ,
    ADD COLUMN skin_attempts   INTEGER NOT NULL DEFAULT 0,
    -- Not tried (again) before this time; also set while the photo is being looked at.
    ADD COLUMN skin_next_at    TIMESTAMPTZ,
    ADD CONSTRAINT product_images_skin_mask_key UNIQUE (skin_mask_key),
    ADD CONSTRAINT product_images_skin_mask_ai CHECK (skin_mask_key IS NULL OR ai_generated),
    ADD CONSTRAINT product_images_skin_mask_checked CHECK (skin_mask_key IS NULL OR skin_checked_at IS NOT NULL),
    ADD CONSTRAINT product_images_skin_attempts CHECK (skin_attempts >= 0);

CREATE INDEX product_images_skin_queue_idx ON product_images (id) WHERE ai_generated AND skin_checked_at IS NULL;
