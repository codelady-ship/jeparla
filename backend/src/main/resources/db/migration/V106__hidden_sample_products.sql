-- One product of a sample page can be hidden (#646): by an admin (ADMIN), or by an import whose package says that the
-- product waits for a photo again (WAITING). A product that comes back with a photo loses WAITING, never ADMIN.

ALTER TABLE sample_products
    ADD COLUMN hidden_by VARCHAR(8),
    ADD CONSTRAINT sample_products_hidden_by CHECK (hidden_by IN ('ADMIN', 'WAITING'));
