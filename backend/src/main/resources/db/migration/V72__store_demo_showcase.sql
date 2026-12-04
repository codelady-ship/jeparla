-- Demo showcase (#320): invented stores loaded by an admin while the live catalog is empty. They are shown
-- with a "Nümunə mağaza (demo)" badge, cannot be contacted (no WhatsApp, no phone) and stay out of the
-- sitemap and search engines. An admin removes them in one step when real sellers come.
ALTER TABLE stores
    ADD COLUMN demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX stores_demo_idx ON stores (id) WHERE demo;
