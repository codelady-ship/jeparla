-- Jewelry the store makes to order from precious metal or with diamonds (#464), beside what it buys and repairs (V81).
-- The contact columns of V81 serve both. Only a store with a VOEN may say so: work in precious metal needs one, while
-- a bijouterie store may have none (V71).
ALTER TABLE stores
    ADD COLUMN makes_gold    BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN makes_silver  BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN makes_diamond BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT stores_makes_tax_id CHECK (tax_id IS NOT NULL OR NOT (makes_gold OR makes_silver OR makes_diamond));
