-- Demo showcase (#320): invented stores loaded by an admin while the live catalog is empty. They are shown
-- with a "Nümunə mağaza (demo)" badge, cannot be contacted (no WhatsApp, no phone) and stay out of the
-- sitemap and search engines. An admin removes them in one step when real sellers come.
ALTER TABLE stores
    ADD COLUMN demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX stores_demo_idx ON stores (id) WHERE demo;

-- Products stay never deleted (V5), except the invented products of a showcase store: the admin's removal deletes
-- them for good, so no invented data is kept. The file name has no "demo" in it on purpose: the demo seed of the
-- demo profile (db/demo) must never run in other environments, and a test checks that by script name.
CREATE FUNCTION jeparla_forbid_product_delete() RETURNS TRIGGER
    LANGUAGE plpgsql
AS
$$
BEGIN
    IF EXISTS (SELECT 1 FROM stores WHERE id = OLD.store_id AND demo) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION '% rows are never deleted; set status and deleted_at instead', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER products_never_deleted ON products;

CREATE TRIGGER products_never_deleted
    BEFORE DELETE
    ON products
    FOR EACH ROW
EXECUTE FUNCTION jeparla_forbid_product_delete();
