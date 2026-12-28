-- A sample page stays with its products while the store that took it over finishes them in the chat (#646).

ALTER TABLE sample_products
    -- The draft the store got for this product, and then the product it made of it. The sample product is shown on the
    -- approved store's page until that product is published; without either of them the store did not want it.
    ADD COLUMN draft_id   BIGINT REFERENCES product_drafts (id) ON DELETE SET NULL,
    ADD COLUMN product_id BIGINT REFERENCES products (id) ON DELETE SET NULL;

CREATE INDEX sample_products_draft ON sample_products (draft_id) WHERE draft_id IS NOT NULL;
CREATE INDEX sample_products_product ON sample_products (product_id) WHERE product_id IS NOT NULL;

-- The clip belongs to a product of the store now, like sample_images.handed_over.
ALTER TABLE sample_videos
    ADD COLUMN handed_over BOOLEAN NOT NULL DEFAULT FALSE;

-- Pages that were taken over before.
UPDATE sample_products p
SET draft_id = d.id
FROM sample_images i
         JOIN product_drafts d ON d.image_key = i.storage_key
WHERE i.sample_product_id = p.id AND i.handed_over;
