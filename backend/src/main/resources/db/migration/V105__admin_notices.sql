-- What waits for an admin decision, as notifications of each admin (#633).
--
-- store_id: the store the notice is about; such a notice goes with the store. item_count: new events of the same kind
-- and store go into the row an admin has not read yet, so ten products of one store are one line. Whether the work is
-- done is not kept here: it is read from the store, its products and documents.

ALTER TABLE notifications
    ADD COLUMN store_id BIGINT REFERENCES stores (id) ON DELETE CASCADE,
    ADD COLUMN item_count INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT notifications_item_count CHECK (item_count >= 1);

CREATE UNIQUE INDEX notifications_store_unread_idx ON notifications (user_id, kind, store_id)
    WHERE read_at IS NULL AND store_id IS NOT NULL;

CREATE INDEX notifications_store_idx ON notifications (store_id) WHERE store_id IS NOT NULL;
