-- After the seller changes the VOEN (V84), an admin looks the new number up and confirms it (#478).
-- tax_id_checked_at: when an admin confirmed the changed number; NULL after a change: not looked at yet.
-- tax_id_before: the number before the open change, to compare with; NULL when there was none.
--   SELECT id, name, tax_id_before, tax_id FROM stores
--   WHERE tax_id IS NOT NULL AND tax_id_changed_at IS NOT NULL AND tax_id_checked_at IS NULL;
ALTER TABLE stores
    ADD COLUMN tax_id_checked_at TIMESTAMPTZ,
    ADD COLUMN tax_id_before     TEXT;
