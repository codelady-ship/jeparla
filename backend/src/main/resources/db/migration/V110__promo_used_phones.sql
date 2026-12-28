-- One promo code per customer also after the account is deleted (#441).
--
-- promo_codes goes with the account, and with it the UNIQUE phone number, so a deleted and reopened account got a second
-- discount. When an account whose code was used is deleted, only a keyed hash of the number stays (az.jeparla.promo
-- PromoPhoneTraces): the number cannot be read back from it. No link to the sale, the store or the person. An unused code
-- leaves nothing. The retention job deletes a hash after 3 years (privacy policy, "How long we keep data").
--
-- The runtime role gets its grants on new tables from the default privileges (V16).

CREATE TABLE promo_used_phones
(
    phone_hash TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT promo_used_phones_hash CHECK (phone_hash ~ '^hmac-sha256:[0-9a-f]{64}$')
);
