-- The store's other addresses, each with the number (and, if given, the name) of the person who answers there (#474).
-- Written by the store itself and public. position is the order the seller chose.
CREATE TABLE store_branches (
    store_id     BIGINT  NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
    position     INTEGER NOT NULL,
    name         TEXT,
    city         TEXT    NOT NULL,
    address      TEXT    NOT NULL,
    contact_name TEXT,
    phone        TEXT    NOT NULL,
    has_whatsapp BOOLEAN NOT NULL,
    PRIMARY KEY (store_id, position),
    CONSTRAINT store_branches_position CHECK (position >= 0),
    CONSTRAINT store_branches_name_length CHECK (char_length(name) BETWEEN 2 AND 80),
    CONSTRAINT store_branches_city_length CHECK (char_length(city) BETWEEN 1 AND 60),
    CONSTRAINT store_branches_address_length CHECK (char_length(address) BETWEEN 5 AND 200),
    CONSTRAINT store_branches_contact_name_length CHECK (char_length(contact_name) BETWEEN 2 AND 80),
    CONSTRAINT store_branches_phone_format CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')
);

-- Public name of the manager at the main address; null when not given.
ALTER TABLE stores
    ADD COLUMN contact_name TEXT,
    ADD CONSTRAINT stores_contact_name_length CHECK (char_length(contact_name) BETWEEN 2 AND 80);
