-- A store of any kind may apply and work without a VOEN (#638, owner's decision of 2026-12-28); it replaces the rules of
-- V71 (precious jewelry) and V83 (made to order). A number that is given is still checked (V3 and the API), and only a
-- store with a number can have its documents approved: that rule is in the API (AdminDocumentService).
ALTER TABLE stores
    DROP CONSTRAINT stores_tax_id_precious,
    DROP CONSTRAINT stores_makes_tax_id;

-- The seller terms no longer say that a seller has a VOEN on Jeparla (frontend/src/content/legal, SellerCode).
INSERT INTO seller_terms_versions (version, published_on)
VALUES (2, DATE '2026-12-28');
