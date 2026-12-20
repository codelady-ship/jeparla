-- The seller may add or change the store's VOEN (#469). When it last changed, so an admin can find the numbers
-- to check again; NULL: still the one given in the application.
--   SELECT id, name, tax_id, tax_id_changed_at FROM stores WHERE tax_id IS NOT NULL ORDER BY tax_id_changed_at DESC NULLS LAST;
ALTER TABLE stores
    ADD COLUMN tax_id_changed_at TIMESTAMPTZ;
