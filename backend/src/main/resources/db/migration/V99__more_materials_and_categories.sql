-- More choices for the seller (#594): a piece that fits nothing in the lists must not be filed under
-- something untrue.

-- Bijouterie materials: titanium, tungsten and aluminium rings, and an alloy the seller cannot name closer.
ALTER TABLE products
    DROP CONSTRAINT products_material,
    ADD CONSTRAINT products_material CHECK (material IS NULL OR material IN (
        'BEADS', 'STAINLESS_STEEL', 'TITANIUM', 'TUNGSTEN', 'ALUMINIUM', 'COPPER', 'BRASS', 'METAL_ALLOY',
        'SILVER_PLATED', 'GOLD_PLATED', 'LEATHER', 'TEXTILE', 'WOOD', 'GLASS', 'CERAMIC', 'RESIN',
        'NATURAL_STONE', 'OTHER'));

-- A ring that is neither an engagement nor a wedding ring and a necklace that is neither a chain nor a
-- pendant had no category of their own (the seller chooses among the leaves only). One statement per row,
-- as in V61, so identity ids follow this order on an empty database.
INSERT INTO categories (parent_id, slug, name_az, name_en, name_ru, sort_order)
SELECT id, 'diger-uzukler', 'Digər üzüklər', 'Other rings', 'Другие кольца', 13
FROM categories WHERE slug = 'uzukler'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (parent_id, slug, name_az, name_en, name_ru, sort_order)
SELECT id, 'diger-boyunbagilar', 'Digər boyunbağılar', 'Other necklaces', 'Другие колье', 14
FROM categories WHERE slug = 'boyunbagilar'
ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (parent_id, slug, name_az, name_en, name_ru, sort_order)
VALUES (NULL, 'ayaq-qolbaqlari', 'Ayaq qolbaqları', 'Anklets', 'Браслеты на ногу', 15)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (parent_id, slug, name_az, name_en, name_ru, sort_order)
VALUES (NULL, 'zaponkalar', 'Zaponkalar', 'Cufflinks', 'Запонки', 16)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (parent_id, slug, name_az, name_en, name_ru, sort_order)
VALUES (NULL, 'diger-zinet-esyalari', 'Digər zinət əşyaları', 'Other jewelry', 'Другие украшения', 17)
ON CONFLICT (slug) DO NOTHING;
