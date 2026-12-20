-- What the store buys from people and what it repairs, with the person to contact about a repair. The store's own
-- statement, not checked by Jeparla. Both contact columns are public and optional: without a number the store's
-- WhatsApp number is shown.
ALTER TABLE stores
    ADD COLUMN buys_gold            BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN buys_silver          BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN buys_diamond         BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN repairs_gold         BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN repairs_silver       BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN repairs_diamond      BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN repair_contact_name  TEXT,
    ADD COLUMN repair_contact_phone TEXT,
    ADD CONSTRAINT stores_repair_contact_name_length CHECK (char_length(repair_contact_name) BETWEEN 2 AND 80),
    ADD CONSTRAINT stores_repair_contact_phone_format CHECK (repair_contact_phone ~ '^\+[1-9][0-9]{7,14}$');
