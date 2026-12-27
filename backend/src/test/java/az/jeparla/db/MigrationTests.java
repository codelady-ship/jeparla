package az.jeparla.db;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import az.jeparla.support.PostgresContainerConfig;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Flyway migrations on a clean PostgreSQL 16 (#32): they apply, they are repeatable, and the
 * schema keeps the money, weight and integrity rules of CLAUDE.md and PLAN 5.2.
 */
@Testcontainers(disabledWithoutDocker = true)
class MigrationTests {

    @Container
    static final PostgreSQLContainer POSTGRES = PostgresContainerConfig.container();

    private static final AtomicInteger SEQ = new AtomicInteger();

    private static MigrateResult firstRun;
    private static Flyway flyway;
    private static JdbcTemplate jdbc;

    @BeforeAll
    static void migrate() {
        flyway = Flyway.configure()
                // As in production: the migration role owns the schema and is not a superuser (#165).
                .dataSource(POSTGRES.getJdbcUrl(), PostgresContainerConfig.MIGRATION_USER,
                        PostgresContainerConfig.MIGRATION_PASSWORD)
                .locations("classpath:db/migration")
                .placeholders(PostgresContainerConfig.placeholders())
                .cleanDisabled(true)
                .load();
        firstRun = flyway.migrate();
        jdbc = new JdbcTemplate(new DriverManagerDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));
    }

    // ------------------------------------------------------------------ migrations

    @Test
    void migrationsApplyOnCleanDatabase() {
        assertThat(firstRun.success).isTrue();
        assertThat(firstRun.initialSchemaVersion).isNull();
        assertThat(firstRun.migrationsExecuted).isGreaterThanOrEqualTo(7);
        flyway.validate();
        assertThat(flyway.migrate().migrationsExecuted).as("second run is a no-op").isZero();
    }

    @Test
    void everyTableFromTheIssueExists() {
        List<String> tables = jdbc.queryForList(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'", String.class);
        assertThat(tables).contains(
                "users", "roles", "user_roles", "stores", "categories", "finenesses", "products",
                "product_images", "product_variants", "product_stones", "favorites", "product_reports",
                "audit_logs", "verification_documents", "metal_price_snapshots", "price_history",
                "refresh_tokens", "product_contact_clicks", "seller_declarations", "document_upload_slots",
                "notifications", "email_outbox");
        assertThat(jdbc.queryForList("SELECT name FROM roles ORDER BY name", String.class))
                .containsExactly("ADMIN", "MERCHANT", "USER");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM pg_extension WHERE extname = 'pg_trgm'", Integer.class))
                .isOne();
    }

    @Test
    void referenceTaxonomyIsInEveryDatabaseAndIdempotent() throws Exception {
        String byParent = """
                SELECT coalesce(p.slug, '-') || '/' || c.slug FROM categories c LEFT JOIN categories p ON p.id = c.parent_id
                WHERE c.slug IN ('uzukler', 'nisan-uzukleri', 'toy-uzukleri', 'sirgalar', 'boyunbagilar', 'zencirler',
                                 'asqilar', 'qolbaqlar', 'destler', 'broslar', 'kisi-zergerliyi', 'usaq-zergerliyi',
                                 'diger-uzukler', 'diger-boyunbagilar', 'ayaq-qolbaqlari', 'zaponkalar',
                                 'diger-zinet-esyalari')
                ORDER BY c.sort_order
                """;
        String finenesses = "SELECT metal || ' ' || value FROM finenesses WHERE label NOT LIKE 'test %' ORDER BY sort_order";
        List<String> tree = List.of("-/uzukler", "uzukler/nisan-uzukleri", "uzukler/toy-uzukleri", "-/sirgalar",
                "-/boyunbagilar", "boyunbagilar/zencirler", "boyunbagilar/asqilar", "-/qolbaqlar", "-/destler",
                "-/broslar", "-/kisi-zergerliyi", "-/usaq-zergerliyi", "uzukler/diger-uzukler",
                "boyunbagilar/diger-boyunbagilar", "-/ayaq-qolbaqlari", "-/zaponkalar", "-/diger-zinet-esyalari");
        List<String> metals = List.of("GOLD 375", "GOLD 583", "GOLD 585", "GOLD 750", "GOLD 916", "GOLD 999",
                "SILVER 875", "SILVER 925", "SILVER 999", "PLATINUM 950");
        assertThat(jdbc.queryForList(byParent, String.class)).containsExactlyElementsOf(tree);
        assertThat(jdbc.queryForList(finenesses, String.class)).containsExactlyElementsOf(metals);

        // A second run (as on a database where the rows already exist) changes nothing.
        String script = new ClassPathResource("db/migration/V61__reference_taxonomy.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        long categories = jdbc.queryForObject("SELECT count(*) FROM categories", Long.class);
        long allFinenesses = jdbc.queryForObject("SELECT count(*) FROM finenesses", Long.class);
        jdbc.execute(script);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM categories", Long.class)).isEqualTo(categories);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM finenesses", Long.class)).isEqualTo(allFinenesses);
        assertThat(jdbc.queryForList(byParent, String.class)).containsExactlyElementsOf(tree);
    }

    // ------------------------------------------------------------------ column types

    @Test
    void noFloatingPointColumns() {
        // The ban (CLAUDE.md) is about money and weight. The one exemption is the image search vector
        // (product_image_embeddings.embedding, float4[]): neither money nor weight, and a similarity score
        // is approximate by nature. Every other column stays NUMERIC.
        List<Map<String, Object>> floats = jdbc.queryForList("""
                SELECT c.table_name, c.column_name, c.data_type, c.udt_name
                FROM information_schema.columns c
                JOIN information_schema.tables t
                  ON t.table_schema = c.table_schema AND t.table_name = c.table_name
                WHERE c.table_schema = 'public'
                  AND t.table_name <> 'flyway_schema_history'
                  AND (c.data_type IN ('real', 'double precision')
                       OR c.udt_name IN ('float4', 'float8', '_float4', '_float8'))
                  AND NOT (c.table_name = 'product_image_embeddings' AND c.column_name = 'embedding')
                """);
        assertThat(floats).as("float/double columns are forbidden (CLAUDE.md)").isEmpty();
    }

    @Test
    void timestampsCarryTimeZone() {
        List<String> naive = jdbc.queryForList("""
                SELECT table_name || '.' || column_name
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name <> 'flyway_schema_history'
                  AND data_type IN ('timestamp without time zone', 'time without time zone')
                """, String.class);
        assertThat(naive).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "product_variants, price, 12, 2",
            "product_variants, weight_grams, 8, 3",
            "product_variants, labor_per_gram, 12, 2",
            "product_variants, min_price, 12, 2",
            "product_stones, carat, 8, 3",
            "price_history, price, 12, 2",
            "metal_price_snapshots, price_per_gram, 14, 4",
    })
    void moneyAndWeightAreNumeric(String table, String column, int precision, int scale) {
        Map<String, Object> type = jdbc.queryForMap("""
                SELECT data_type, numeric_precision, numeric_scale
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = ? AND column_name = ?
                """, table, column);
        assertThat(type).containsEntry("data_type", "numeric")
                .containsEntry("numeric_precision", precision)
                .containsEntry("numeric_scale", scale);
    }

    @Test
    void everyPriceHasACurrencyColumn() {
        for (String table : List.of("product_variants", "price_history", "metal_price_snapshots")) {
            Map<String, Object> type = jdbc.queryForMap("""
                    SELECT data_type, character_maximum_length
                    FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = ? AND column_name = 'currency'
                    """, table);
            assertThat(type).as(table).containsEntry("data_type", "character")
                    .containsEntry("character_maximum_length", 3);
        }
    }

    @Test
    void everyForeignKeyStatesItsDeleteRule() {
        // information_schema reports NO ACTION when ON DELETE was left out.
        List<String> implicit = jdbc.queryForList("""
                SELECT tc.table_name || '.' || tc.constraint_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.referential_constraints rc
                  ON rc.constraint_schema = tc.constraint_schema AND rc.constraint_name = tc.constraint_name
                WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY'
                  AND rc.delete_rule = 'NO ACTION'
                """, String.class);
        assertThat(implicit).isEmpty();
    }

    // ------------------------------------------------------------------ constraints

    // ------------------------------------------------------------------ store posts (#349, V72)

    @Test
    void storePostsKeepTheirLimitsInTheSchema() {
        long store = store(merchant());
        long photoPost = post(store, "PHOTO", "Yeni kolleksiya");
        long n = SEQ.incrementAndGet();
        media(photoPost, "stores/" + store + "/posts/p" + n + ".jpg", "image/jpeg", 2_000_000, null, null, 0);
        // Unknown media type, a caption over 300 characters or an empty one.
        assertThatThrownBy(() -> post(store, "REEL", null))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("store_posts_media_type");
        assertThatThrownBy(() -> post(store, "PHOTO", "x".repeat(301)))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("store_posts_caption");
        assertThatThrownBy(() -> post(store, "PHOTO", ""))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("store_posts_caption");
        // Another type, an 11th photo, a photo over 15 MB, a duration on a photo.
        assertThatThrownBy(() -> media(photoPost, "k" + n + "-gif", "image/gif", 10, null, null, 1))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("store_post_media_content_type");
        assertThatThrownBy(() -> media(photoPost, "k" + n + "-11", "image/jpeg", 10, null, null, 10))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("store_post_media_sort_order");
        assertThatThrownBy(() -> media(photoPost, "k" + n + "-big", "image/jpeg", 15_728_641, null, null, 1))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("store_post_media_size");
        assertThatThrownBy(() -> media(photoPost, "k" + n + "-dur", "image/jpeg", 10, 20_000, null, 1))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("store_post_media_duration");

        long videoPost = post(store, "VIDEO", null);
        media(videoPost, "k" + n + "-ok.mp4", "video/mp4", 31_457_280, 60_500, "k" + n + "-poster.jpg", 0);
        // A video over 30 MB, shorter than 15 s or longer than 60 s.
        assertThatThrownBy(() -> media(videoPost, "k" + n + "-big.mp4", "video/mp4", 31_457_281, 30_000, null, 1))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("store_post_media_size");
        assertThatThrownBy(() -> media(videoPost, "k" + n + "-short.mp4", "video/mp4", 10, 14_499, null, 1))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("store_post_media_duration");
        assertThatThrownBy(() -> media(videoPost, "k" + n + "-long.mp4", "video/mp4", 10, 60_501, null, 1))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("store_post_media_duration");

        // Deleting a post deletes its media; deleting a store would delete its posts.
        jdbc.update("DELETE FROM store_posts WHERE id = ?", photoPost);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_post_media WHERE post_id = ?", Integer.class,
                photoPost)).isZero();
        assertThat(jdbc.queryForObject("""
                SELECT rc.delete_rule FROM information_schema.referential_constraints rc
                JOIN information_schema.key_column_usage k ON k.constraint_name = rc.constraint_name
                WHERE k.table_name = 'store_posts' AND k.column_name = 'store_id'
                """, String.class)).isEqualTo("CASCADE");
        assertThat(jdbc.queryForList("SELECT indexname FROM pg_indexes WHERE tablename = 'store_posts'",
                String.class)).contains("store_posts_store_created_idx");
    }

    @Test
    void photosOfAPostSwapPlacesInOneTransaction() {
        long post = post(store(merchant()), "PHOTO", null);
        long n = SEQ.incrementAndGet();
        long a = media(post, "swap-a-" + n + ".jpg", "image/jpeg", 10, null, null, 0);
        long b = media(post, "swap-b-" + n + ".jpg", "image/jpeg", 10, null, null, 1);
        TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource()));
        tx.executeWithoutResult(status -> {
            jdbc.update("UPDATE store_post_media SET sort_order = 1 WHERE id = ?", a);
            jdbc.update("UPDATE store_post_media SET sort_order = 0 WHERE id = ?", b);
        });
        assertThat(jdbc.queryForObject("SELECT sort_order FROM store_post_media WHERE id = ?", Integer.class, b))
                .isZero();
        // Two photos at the same place are still refused at commit.
        assertThatThrownBy(() -> media(post, "swap-c-" + n + ".jpg", "image/jpeg", 10, null, null, 0))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("store_post_media_post_order_key");
    }

    @Test
    void postUploadsHaveNoProductAndProductUploadsHaveOne() {
        long store = store(merchant());
        long n = SEQ.incrementAndGet();
        jdbc.update("""
                INSERT INTO image_upload_slots (storage_key, product_id, store_id, kind, created_at, expires_at)
                VALUES (?, NULL, ?, 'POST_VIDEO', now(), now() + interval '10 minutes')
                """, "stores/" + store + "/posts/u" + n + ".mp4", store);
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO image_upload_slots (storage_key, product_id, store_id, kind, created_at, expires_at)
                VALUES (?, NULL, ?, 'GALLERY', now(), now() + interval '10 minutes')
                """, "u" + n + "-gallery.jpg", store))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("image_upload_slots_owner");
    }

    @Test
    void storeInstagramIsABareHandle() {
        long store = store(merchant());
        jdbc.update("UPDATE stores SET instagram = 'ayzer.zergerlik_1' WHERE id = ?", store);
        for (String bad : new String[] {"@ayzer", "https://instagram.com/ayzer", ".ayzer", "ayzer.", "a..b",
                "x".repeat(31), ""}) {
            assertThatThrownBy(() -> jdbc.update("UPDATE stores SET instagram = ? WHERE id = ?", bad, store))
                    .as(bad).isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining("stores_instagram");
        }
    }

    @Test
    void negativePriceAndWeightAreRejected() {
        long product = product(store(merchant()));
        long fineness = fineness();
        assertThatThrownBy(() -> variant(product, fineness, "NEG-1", "-0.01", "3.250"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_price");
        assertThatThrownBy(() -> variant(product, fineness, "NEG-2", "100.00", "0.000"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_weight");
    }

    @Test
    void skuIsUniqueWithinAStoreOnly() {
        long storeA = store(merchant());
        long storeB = store(merchant());
        long fineness = fineness();
        long productA1 = product(storeA);
        long productA2 = product(storeA);
        long productB = product(storeB);

        long first = variant(productA1, fineness, "RING-585", "1248.50", "3.250");
        assertThatThrownBy(() -> variant(productA2, fineness, "RING-585", "900.00", "2.000"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_store_sku_key");
        variant(productB, fineness, "RING-585", "900.00", "2.000");

        // A removed variant frees its SKU.
        jdbc.update("UPDATE product_variants SET deleted_at = now() WHERE id = ?", first);
        variant(productA2, fineness, "RING-585", "900.00", "2.000");
    }

    @Test
    void variantStoreMustMatchItsProduct() {
        long product = product(store(merchant()));
        long otherStore = store(merchant());
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO product_variants (product_id, store_id, sku, fineness_id, weight_grams, price)
                VALUES (?, ?, 'X-1', ?, 1.000, 1.00)
                """, product, otherStore, fineness()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_product_fk");
    }

    @Test
    void variantFinenessMustBeOfTheProductMetal() {
        long goldProduct = product(store(merchant()));
        long silver = fineness("SILVER");
        assertThatThrownBy(() -> variant(goldProduct, silver, "SILVER-ON-GOLD", "80.00", "2.000"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_product_metal_fk");

        // The metal column is the fineness metal whatever the caller writes.
        long variant = variant(goldProduct, fineness(), "GOLD-1", "900.00", "2.000");
        jdbc.update("UPDATE product_variants SET metal = 'SILVER' WHERE id = ?", variant);
        assertThat(jdbc.queryForObject("SELECT metal FROM product_variants WHERE id = ?", String.class, variant))
                .isEqualTo("GOLD");
        assertThatThrownBy(() -> jdbc.update("UPDATE product_variants SET fineness_id = ? WHERE id = ?", silver, variant))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_product_metal_fk");
        assertThatThrownBy(() -> jdbc.update("UPDATE product_variants SET fineness_id = -1 WHERE id = ?", variant))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fineness -1 does not exist");
    }

    @Test
    void finenessInUseKeepsItsMetal() {
        long fineness = fineness();
        variant(product(store(merchant())), fineness, "KEEP-1", "900.00", "2.000");
        assertThatThrownBy(() -> jdbc.update("UPDATE finenesses SET metal = 'SILVER' WHERE id = ?", fineness))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_fineness_metal_fk");
    }

    @Test
    void productMetalChangesTogetherWithItsVariants() {
        long product = product(store(merchant()));
        long variant = variant(product, fineness(), "MOVE-1", "900.00", "2.000");
        long silver = fineness("SILVER");

        // Alone, the product cannot leave its variants on the old metal (checked at commit).
        assertThatThrownBy(() -> jdbc.update("UPDATE products SET metal = 'SILVER' WHERE id = ?", product))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("product_variants_product_metal_fk");

        // Product first, variant second, one transaction: accepted.
        TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource()));
        tx.executeWithoutResult(status -> {
            jdbc.update("UPDATE products SET metal = 'SILVER' WHERE id = ?", product);
            jdbc.update("UPDATE product_variants SET fineness_id = ? WHERE id = ?", silver, variant);
        });
        assertThat(jdbc.queryForObject("SELECT metal FROM product_variants WHERE id = ?", String.class, variant))
                .isEqualTo("SILVER");
    }

    @Test
    void decimalsAreStoredExactly() {
        long variant = variant(product(store(merchant())), fineness(), "EXACT-1", "1248.50", "3.250");
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT price, weight_grams FROM product_variants WHERE id = ?", variant);
        assertThat(row.get("price")).isEqualTo(new BigDecimal("1248.50"));
        assertThat(row.get("weight_grams")).isEqualTo(new BigDecimal("3.250"));
    }

    @Test
    void productsAreNeverDeleted() {
        long product = product(store(merchant()));
        assertThatThrownBy(() -> jdbc.update("DELETE FROM products WHERE id = ?", product))
                .isInstanceOf(DataAccessException.class)
                .hasMessageContaining("never deleted");
        jdbc.update("UPDATE products SET status = 'INACTIVE', deleted_at = now() WHERE id = ?", product);
        assertThatThrownBy(() -> jdbc.update("UPDATE products SET status = 'DRAFT' WHERE id = ?", product))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("products_deleted_is_inactive");
    }

    @Test
    void slugsAreUnique() {
        long store = store(merchant());
        String slug = jdbc.queryForObject("SELECT slug FROM stores WHERE id = ?", String.class, store);
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO stores (owner_id, slug, name, city, address, whatsapp, legal_type, tax_id)
                VALUES (?, ?, 'Copy', 'Baku', 'Nizami 1', '+994501234567', 'COMPANY', '1234567890')
                """, merchant(), slug))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("stores_slug_key");
    }

    @Test
    void favoriteIsUniquePerUserAndProduct() {
        long buyer = user();
        long product = product(store(merchant()));
        jdbc.update("INSERT INTO favorites (user_id, product_id) VALUES (?, ?)", buyer, product);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO favorites (user_id, product_id) VALUES (?, ?)", buyer, product))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("favorites_user_product_key");

        // Deleting the account removes its favorites (ON DELETE CASCADE).
        jdbc.update("DELETE FROM users WHERE id = ?", buyer);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM favorites WHERE user_id = ?", Integer.class, buyer))
                .isZero();
    }

    @Test
    void ownerOfAStoreCannotBeDeleted() {
        long owner = merchant();
        store(owner);
        assertThatThrownBy(() -> jdbc.update("DELETE FROM users WHERE id = ?", owner))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void repricingFromTheSameQuoteIsWrittenOnce() {
        long variant = variant(product(store(merchant())), fineness(), "HIST-1", "500.00", "2.000");
        long snapshot = jdbc.queryForObject("""
                INSERT INTO metal_price_snapshots (metal, quote_date, price_per_ounce, price_per_gram, source)
                VALUES ('GOLD', DATE '2026-01-01' + CAST(? AS INTEGER), 4500.1234, 144.6844, 'CBAR')
                RETURNING id
                """, Long.class, SEQ.incrementAndGet());
        String insert = """
                INSERT INTO price_history (variant_id, price, currency, reason, metal_snapshot_id)
                VALUES (?, 510.00, 'AZN', 'METAL_PRICE', ?)
                """;
        jdbc.update(insert, variant, snapshot);
        assertThatThrownBy(() -> jdbc.update(insert, variant, snapshot))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("price_history_variant_snapshot_key");
    }

    // ------------------------------------------------------------------ search folding

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "Üzük              | uzuk",
            "Sırğa             | sirga",
            "QIZIL üzük, 585!  | qizil uzuk 585",
            "İnci boyunbağı    | inci boyunbagi",
            "Əl işi Çəngəl Şah | el isi cengel sah",
            "Кольцо Ёлка       | кольцо елка",
    })
    void foldMatchesTheFrontendNormalization(String input, String expected) {
        assertThat(jdbc.queryForObject("SELECT jeparla_fold(?)", String.class, input)).isEqualTo(expected);
    }

    @Test
    void productSearchColumnIsFolded() {
        long product = product(store(merchant()));
        jdbc.update("UPDATE products SET name_az = 'Qızıl üzük', name_ru = 'Золотое кольцо' WHERE id = ?", product);
        assertThat(jdbc.queryForObject("SELECT search_text FROM products WHERE id = ?", String.class, product))
                .isEqualTo("qizil uzuk золотое кольцо");

        // Typo-tolerant: "qizil uzk" is similar enough to "Qızıl üzük" for the trigram operator.
        jdbc.update("UPDATE products SET name_ru = NULL WHERE id = ?", product);
        assertThat(jdbc.queryForObject(
                "SELECT search_text % jeparla_fold('qizil uzk') FROM products WHERE id = ?",
                Boolean.class, product)).isTrue();
    }

    // ------------------------------------------------------------------ fixtures

    private static long user() {
        int n = SEQ.incrementAndGet();
        return jdbc.queryForObject("""
                INSERT INTO users (email, password_hash, display_name) VALUES (?, 'x', 'Test user') RETURNING id
                """, Long.class, "user" + n + "@jeparla.test");
    }

    private static long merchant() {
        long id = user();
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'MERCHANT'", id);
        return id;
    }

    private static long store(long owner) {
        int n = SEQ.incrementAndGet();
        return jdbc.queryForObject("""
                INSERT INTO stores (owner_id, slug, name, city, address, whatsapp, legal_type, tax_id)
                VALUES (?, ?, ?, 'Baku', 'Nizami 1', '+994501234567', 'COMPANY', '1234567890') RETURNING id
                """, Long.class, owner, "store-" + n, "Store " + n);
    }

    private static long category() {
        int n = SEQ.incrementAndGet();
        return jdbc.queryForObject("""
                INSERT INTO categories (slug, name_az, name_en, name_ru) VALUES (?, 'Üzük', 'Ring', 'Кольцо') RETURNING id
                """, Long.class, "uzuk-" + n);
    }

    private static long fineness() {
        return fineness("GOLD");
    }

    private static long fineness(String metal) {
        int n = SEQ.incrementAndGet();
        return jdbc.queryForObject("""
                INSERT INTO finenesses (metal, value, label) VALUES (?, ?, ?) RETURNING id
                """, Long.class, metal, n, "test " + n);
    }

    private static long product(long store) {
        int n = SEQ.incrementAndGet();
        return jdbc.queryForObject("""
                INSERT INTO products (store_id, category_id, slug, name_az, metal) VALUES (?, ?, ?, 'Qızıl üzük', 'GOLD')
                RETURNING id
                """, Long.class, store, category(), "product-" + n);
    }

    private static long variant(long product, long fineness, String sku, String price, String weight) {
        return jdbc.queryForObject("""
                INSERT INTO product_variants (product_id, store_id, sku, fineness_id, weight_grams, price)
                SELECT id, store_id, ?, ?, ?, ? FROM products WHERE id = ?
                RETURNING id
                """, Long.class, sku, fineness, new BigDecimal(weight), new BigDecimal(price), product);
    }

    private static long post(long store, String mediaType, String caption) {
        return jdbc.queryForObject("INSERT INTO store_posts (store_id, media_type, caption) VALUES (?, ?, ?)"
                + " RETURNING id", Long.class, store, mediaType, caption);
    }

    private static long media(long post, String key, String type, long size, Integer durationMs, String posterKey,
            int sortOrder) {
        return jdbc.queryForObject("""
                INSERT INTO store_post_media (post_id, storage_key, content_type, size_bytes, width, height,
                                              duration_ms, poster_key, sort_order)
                VALUES (?, ?, ?, ?, 1080, 1920, ?, ?, ?) RETURNING id
                """, Long.class, post, key, type, size, durationMs, posterKey, sortOrder);
    }
}
