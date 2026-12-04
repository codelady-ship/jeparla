-- Demo showcase (#320): three invented stores with 18 products, loaded by an admin from the panel while the live
-- catalog has no real stores (owner's decision on #320, variant 2). Everything here is invented and says so:
-- the stores are marked demo (V72) and shown with a "Nümunə mağaza (demo)" badge, their names and descriptions say
-- "nümunə", they are not verified (no seller or documents check is claimed) and the API sends no WhatsApp or phone
-- for them. Prices are FIXED (no link to the real CBAR quotes, no invented quote is written). Photos are the free
-- demo photos in frontend/public/demo (credits in docs/credits.md), addressed by demo/ keys.
--
-- One DO block, run in the admin's transaction (AdminDemoShowcaseService). The demo owners are accounts without a
-- password hash that BCrypt can match, without a role: nobody can sign in as them.
DO
$$
DECLARE
    r          RECORD;
    product_id BIGINT;
BEGIN
    INSERT INTO users (email, password_hash, display_name, email_verified, preferred_locale, created_at, updated_at)
    SELECT 'demo-showcase-' || n || '@jeparla.invalid', 'DEMO-ACCOUNT-NO-LOGIN', 'Nümunə mağaza ' || n, FALSE, 'az',
           now(), now()
    FROM generate_series(1, 3) AS n;

    INSERT INTO stores (owner_id, slug, name, description_az, description_en, description_ru, city, address,
                        whatsapp, phone, opening_hours, legal_type, tax_id, status, seller_status, documents_status,
                        identity_status, approved_at, created_at, updated_at, demo)
    SELECT (SELECT u.id FROM users u WHERE u.email = 'demo-showcase-' || s.n || '@jeparla.invalid'),
           s.slug, s.name,
           s.az || ' Bu, Jeparla-nın nümunə mağazasıdır: real mağaza deyil, məhsullar satılmır.',
           s.en || ' This is a Jeparla demo store: not a real store, nothing is for sale.',
           s.ru || ' Это демонстрационный магазин Jeparla: не настоящий магазин, товары не продаются.',
           s.city, s.city || ', nümunə ünvan',
           '+99400000000' || s.n, '+99400000000' || s.n,
           'Mo-Sa 10:00-19:00', 'COMPANY', '000000000' || s.n, 'APPROVED', 'NONE', 'NONE', 'NONE',
           now(), now(), now(), TRUE
    FROM (VALUES (1, 'numune-qizil-demo', 'Nümunə Qızıl (demo)', 'Bakı',
                  'Qızıl üzük, sırğa və zəncirlərin nümunə vitrini.',
                  'A sample showcase of gold rings, earrings and chains.',
                  'Образец витрины золотых колец, серёг и цепочек.'),
                 (2, 'numune-gumus-demo', 'Nümunə Gümüş (demo)', 'Gəncə',
                  'Gümüş zərgərliyin nümunə vitrini.',
                  'A sample showcase of silver jewelry.',
                  'Образец витрины серебряных украшений.'),
                 (3, 'numune-atelye-demo', 'Nümunə Atelye (demo)', 'Sumqayıt',
                  'Asqı, dəst və qolbaqların nümunə vitrini.',
                  'A sample showcase of pendants, sets and bracelets.',
                  'Образец витрины подвесок, комплектов и браслетов.'))
             AS s (n, slug, name, city, az, en, ru);

    FOR r IN
        SELECT d.*, st.id AS store_id, c.id AS category_id, f.id AS fineness_id
        FROM (VALUES (1, 1, 'nisan-uzukleri', 'GOLD', 585, 2.400, 890.00, 'ring-gold-1', 71936,
                      'qızıl nişan üzüyü', 'gold engagement ring', 'золотое помолвочное кольцо'),
                     (1, 2, 'toy-uzukleri', 'GOLD', 585, 3.100, 640.00, 'ring-gold-1', 71936,
                      'qızıl toy üzüyü', 'gold wedding ring', 'золотое обручальное кольцо'),
                     (1, 3, 'sirgalar', 'GOLD', 585, 2.000, 420.00, 'earrings-gold-1', 49094,
                      'qızıl sırğa', 'gold earrings', 'золотые серьги'),
                     (1, 4, 'sirgalar', 'GOLD', 750, 1.800, 510.00, 'earrings-gold-2', 64251,
                      'qızıl sırğa', 'gold earrings', 'золотые серьги'),
                     (1, 5, 'zencirler', 'GOLD', 585, 4.500, 980.00, 'necklace-gold-1', 128523,
                      'qızıl zəncir', 'gold chain', 'золотая цепочка'),
                     (1, 6, 'qolbaqlar', 'GOLD', 585, 5.200, 1150.00, 'bracelet-gold-2', 50363,
                      'qızıl qolbaq', 'gold bracelet', 'золотой браслет'),
                     (2, 1, 'toy-uzukleri', 'SILVER', 925, 3.000, 65.00, 'ring-silver-1', 52362,
                      'gümüş toy üzüyü', 'silver wedding ring', 'серебряное обручальное кольцо'),
                     (2, 2, 'nisan-uzukleri', 'SILVER', 925, 2.600, 85.00, 'ring-silver-3', 39684,
                      'gümüş nişan üzüyü', 'silver engagement ring', 'серебряное помолвочное кольцо'),
                     (2, 3, 'sirgalar', 'SILVER', 925, 2.200, 55.00, 'earrings-silver-1', 48239,
                      'gümüş sırğa', 'silver earrings', 'серебряные серьги'),
                     (2, 4, 'zencirler', 'SILVER', 925, 6.000, 120.00, 'necklace-silver-1', 42452,
                      'gümüş zəncir', 'silver chain', 'серебряная цепочка'),
                     (2, 5, 'asqilar', 'SILVER', 925, 2.800, 70.00, 'necklace-silver-2', 124348,
                      'gümüş asqı', 'silver pendant', 'серебряная подвеска'),
                     (2, 6, 'qolbaqlar', 'SILVER', 925, 8.500, 140.00, 'bracelet-silver-1', 81001,
                      'gümüş qolbaq', 'silver bracelet', 'серебряный браслет'),
                     (3, 1, 'asqilar', 'GOLD', 585, 1.900, 380.00, 'necklace-gold-2', 69717,
                      'qızıl asqı', 'gold pendant', 'золотая подвеска'),
                     (3, 2, 'destler', 'GOLD', 585, 9.000, 2100.00, 'necklace-gold-3', 66841,
                      'qızıl dəst', 'gold set', 'золотой комплект'),
                     (3, 3, 'sirgalar', 'GOLD', 585, 1.500, 330.00, 'earrings-gold-3', 32781,
                      'qızıl sırğa', 'gold earrings', 'золотые серьги'),
                     (3, 4, 'qolbaqlar', 'GOLD', 375, 4.000, 520.00, 'bracelet-gold-3', 39995,
                      'qızıl qolbaq', 'gold bracelet', 'золотой браслет'),
                     (3, 5, 'zencirler', 'SILVER', 925, 5.000, 95.00, 'necklace-silver-3', 45551,
                      'gümüş zəncir', 'silver chain', 'серебряная цепочка'),
                     (3, 6, 'toy-uzukleri', 'GOLD', 750, 3.600, 890.00, 'ring-gold-1', 71936,
                      'qızıl toy üzüyü', 'gold wedding ring', 'золотое обручальное кольцо'))
                 AS d (store_n, k, category_slug, metal, fineness, weight, price, photo, size_bytes, az, en, ru)
                 JOIN stores st ON st.slug = (ARRAY ['numune-qizil-demo', 'numune-gumus-demo',
                     'numune-atelye-demo'])[d.store_n]
                 JOIN categories c ON c.slug = d.category_slug
                 JOIN finenesses f ON f.metal = d.metal AND f.value = d.fineness
        ORDER BY d.store_n, d.k
    LOOP
        INSERT INTO products (store_id, category_id, slug, name_az, name_en, name_ru, description_az, description_en,
                              description_ru, metal, status, expertise_status, submitted_at, published_at, created_at,
                              updated_at)
        VALUES (r.store_id, r.category_id, 'numune-demo-' || r.store_n || '-' || r.k,
                'Nümunə: ' || r.az || ' ' || r.fineness,
                'Sample: ' || r.en || ' ' || r.fineness,
                'Образец: ' || r.ru || ' ' || r.fineness,
                'Nümunə məhsul, real deyil: satılmır və mağaza ilə əlaqə yoxdur.',
                'Demo product, not real: it is not for sale and the store cannot be contacted.',
                'Демонстрационный товар, не настоящий: не продаётся, связаться с магазином нельзя.',
                r.metal, 'APPROVED', 'NONE', now(), now(), now(), now())
        RETURNING id INTO product_id;

        INSERT INTO product_variants (product_id, store_id, sku, fineness_id, weight_grams, price, currency,
                                      pricing_mode, labor_per_gram, labor_fixed, stone_price, markup_percent,
                                      stock_status, price_updated_at, created_at, updated_at)
        VALUES (product_id, r.store_id, 'DEMO-' || r.store_n || '-' || r.k, r.fineness_id, r.weight, r.price, 'AZN',
                'FIXED', 0, 0, 0, 0, 'IN_STOCK', now(), now(), now());

        INSERT INTO product_images (product_id, storage_key, alt_az, alt_en, alt_ru, width, height, content_type,
                                    size_bytes, ai_generated, sort_order, created_at)
        VALUES (product_id, 'demo/' || r.photo || '.jpg#showcase-' || r.store_n || '-' || r.k,
                'Nümunə: ' || r.az, 'Sample: ' || r.en, 'Образец: ' || r.ru,
                800, 1000, 'image/jpeg', r.size_bytes, FALSE, 0, now());
    END LOOP;

    IF (SELECT count(*) FROM products p JOIN stores s ON s.id = p.store_id WHERE s.demo) <> 18 THEN
        RAISE EXCEPTION 'Jeparla demo showcase: reference categories or finenesses are missing';
    END IF;
END
$$
