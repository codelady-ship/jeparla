-- About 50 materials in groups (#640): the bijouterie materials the seller could not name before. Gold, silver,
-- platinum and palladium stay metals with a fineness (PRECIOUS); a plated piece is never one of them.
ALTER TABLE products
    DROP CONSTRAINT products_material,
    ADD CONSTRAINT products_material CHECK (material IS NULL OR material IN (
        'BEADS', 'STAINLESS_STEEL', 'TITANIUM', 'TUNGSTEN', 'ALUMINIUM', 'COPPER', 'BRASS', 'METAL_ALLOY',
        'SILVER_PLATED', 'GOLD_PLATED', 'LEATHER', 'TEXTILE', 'WOOD', 'GLASS', 'CERAMIC', 'RESIN',
        'NATURAL_STONE', 'BRONZE', 'CUPRONICKEL', 'COBALT_CHROME', 'IRON', 'ROSE_GOLD_PLATED',
        'RHODIUM_PLATED', 'AGATE', 'AMETHYST', 'TURQUOISE', 'LAPIS_LAZULI', 'MALACHITE', 'JADE', 'ONYX',
        'QUARTZ', 'TIGER_EYE', 'HEMATITE', 'MOONSTONE', 'PEARL', 'MOTHER_OF_PEARL', 'AMBER', 'SHELL',
        'FAUX_LEATHER', 'SILK', 'CORD', 'CRYSTAL', 'FAUX_PEARL', 'ENAMEL', 'POLYMER_CLAY', 'SILICONE',
        'OTHER'));

-- Words a buyer may type for a material, folded (jeparla_fold) and in az, en and ru. A plated piece has no word for
-- gold or silver here, nor one so close that a typo match takes it ("позолота" for "золота"): a search for gold must
-- not bring it because of its coating.
CREATE FUNCTION jeparla_material_words(material TEXT) RETURNS TEXT
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
RETURN CASE material
    WHEN 'BEADS' THEN 'muncuq beads бусины'
    WHEN 'STAINLESS_STEEL' THEN 'paslanmayan polad stainless steel нержавеющая сталь'
    WHEN 'TITANIUM' THEN 'titan titanium титан'
    WHEN 'TUNGSTEN' THEN 'volfram tungsten вольфрам'
    WHEN 'ALUMINIUM' THEN 'aluminium aluminum алюминий'
    WHEN 'COPPER' THEN 'mis copper медь'
    WHEN 'BRASS' THEN 'latun brass латунь'
    WHEN 'METAL_ALLOY' THEN 'erinti alloy сплав'
    WHEN 'SILVER_PLATED' THEN 'ortuklu plated покрытие'
    WHEN 'GOLD_PLATED' THEN 'ortuklu plated позолоченный'
    WHEN 'LEATHER' THEN 'deri leather кожа'
    WHEN 'TEXTILE' THEN 'parca textile fabric текстиль ткань'
    WHEN 'WOOD' THEN 'agac wood дерево'
    WHEN 'GLASS' THEN 'suse glass стекло'
    WHEN 'CERAMIC' THEN 'keramika ceramic керамика'
    WHEN 'RESIN' THEN 'qatran resin смола'
    WHEN 'NATURAL_STONE' THEN 'tebii das natural stone натуральный камень'
    WHEN 'BRONZE' THEN 'burunc bronze бронза'
    WHEN 'CUPRONICKEL' THEN 'melxior cupronickel мельхиор'
    WHEN 'COBALT_CHROME' THEN 'kobalt xrom cobalt chrome кобальт хром'
    WHEN 'IRON' THEN 'demir iron железо'
    WHEN 'ROSE_GOLD_PLATED' THEN 'cehrayi ortuklu rose plated розовый позолоченный'
    WHEN 'RHODIUM_PLATED' THEN 'rodium ortuk rhodium plated родиевое покрытие'
    WHEN 'AGATE' THEN 'eqiq agate агат'
    WHEN 'AMETHYST' THEN 'ametist amethyst аметист'
    WHEN 'TURQUOISE' THEN 'firuze turquoise бирюза'
    WHEN 'LAPIS_LAZULI' THEN 'lazurit lapis lazuli лазурит'
    WHEN 'MALACHITE' THEN 'malaxit malachite малахит'
    WHEN 'JADE' THEN 'yesem jade нефрит'
    WHEN 'ONYX' THEN 'oniks onyx оникс'
    WHEN 'QUARTZ' THEN 'kvars quartz кварц'
    WHEN 'TIGER_EYE' THEN 'peleng gozu tiger s eye тигровый глаз'
    WHEN 'HEMATITE' THEN 'hematit hematite гематит'
    WHEN 'MOONSTONE' THEN 'ay dasi moonstone лунный камень'
    WHEN 'PEARL' THEN 'mirvari pearl жемчуг'
    WHEN 'MOTHER_OF_PEARL' THEN 'sedef mother of pearl перламутр'
    WHEN 'AMBER' THEN 'kehreba amber янтарь'
    WHEN 'SHELL' THEN 'baliqqulagi shell ракушка baliq qulagi seashell'
    WHEN 'FAUX_LEATHER' THEN 'suni deri faux leather искусственная кожа ekoderi экокожа'
    WHEN 'SILK' THEN 'ipek silk шелк'
    WHEN 'CORD' THEN 'ip ve kordon cord шнур'
    WHEN 'CRYSTAL' THEN 'bullur crystal хрусталь kristal кристалл'
    WHEN 'FAUX_PEARL' THEN 'suni mirvari imitation pearl искусственный жемчуг'
    WHEN 'ENAMEL' THEN 'mina enamel эмаль emal'
    WHEN 'POLYMER_CLAY' THEN 'polimer gil polymer clay полимерная глина'
    WHEN 'SILICONE' THEN 'silikon silicone силикон'
    ELSE '' END;

-- The names come first, as before; the material's words follow them. PostgreSQL 16 cannot change the expression of a
-- generated column, so it is made again with its index (V5).
ALTER TABLE products
    DROP COLUMN search_text;
ALTER TABLE products
    ADD COLUMN search_text TEXT GENERATED ALWAYS AS (
        jeparla_fold(name_az || ' ' || coalesce(name_en, '') || ' ' || coalesce(name_ru, '')
            || ' ' || jeparla_material_words(material))) STORED;
CREATE INDEX products_search_text_trgm_idx ON products USING gin (search_text gin_trgm_ops);

-- The material filter of the public catalog.
CREATE INDEX products_public_material_idx ON products (material)
    WHERE status = 'APPROVED' AND deleted_at IS NULL AND material IS NOT NULL;
