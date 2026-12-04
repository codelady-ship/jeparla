package az.jeparla.admin;

import az.jeparla.admin.dto.DemoShowcaseDto;
import az.jeparla.common.error.ApiException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Demo showcase (#320, owner's decision: variant 2): while the live catalog has no real stores, an admin can load
 * three invented stores with 18 products ({@code showcase/demo-showcase.sql}) and remove all of them in one step
 * when real sellers come. The stores are marked {@code stores.demo} (V72): the site shows them with a "Nümunə
 * mağaza (demo)" badge, sends no WhatsApp or phone for them, keeps them out of the sitemap and search engines and
 * does not count contact clicks. Real stores and products are never touched. Both actions are audited.
 */
@Service
public class AdminDemoShowcaseService {

    static final String SCRIPT = "showcase/demo-showcase.sql";
    /** Advisory lock key of the load ("DEMO320" in ASCII). */
    private static final long LOCK_KEY = 0x44454D4F333230L;

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public AdminDemoShowcaseService(JdbcTemplate jdbc, AuditService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public DemoShowcaseDto status() {
        return counts();
    }

    /** Loads the showcase; 409 {@code admin.demo_showcase_loaded} while it is already there. */
    @Transactional
    public DemoShowcaseDto load() {
        // One load at a time: a second one waits here until the first commits, then sees its stores.
        jdbc.execute("SELECT pg_advisory_xact_lock(" + LOCK_KEY + ")");
        if (counts().stores() > 0) {
            throw new ApiException(HttpStatus.CONFLICT, "admin.demo_showcase_loaded");
        }
        jdbc.execute(script());
        DemoShowcaseDto loaded = counts();
        audit.record("DEMO_SHOWCASE_LOADED", AuditTargetType.CATALOG, null, null, null,
                "{\"stores\":" + loaded.stores() + ",\"products\":" + loaded.products() + "}");
        return loaded;
    }

    /**
     * Deletes every demo store with its products, photos and variants, and the demo owner accounts. Repeating it is
     * a no-op. Answers the counts after the removal (zero).
     */
    @Transactional
    public DemoShowcaseDto remove() {
        DemoShowcaseDto before = counts();
        if (before.stores() == 0) {
            return before;
        }
        String demoProducts = "SELECT p.id FROM products p JOIN stores s ON s.id = p.store_id WHERE s.demo";
        // Visitor reports about demo products are about invented data; they go with it.
        jdbc.update("DELETE FROM product_reports WHERE product_id IN (" + demoProducts + ")"
                + " OR store_id IN (SELECT id FROM stores WHERE demo)");
        jdbc.update("DELETE FROM price_history WHERE variant_id IN (SELECT v.id FROM product_variants v"
                + " JOIN stores s ON s.id = v.store_id WHERE s.demo)");
        jdbc.update("DELETE FROM products WHERE store_id IN (SELECT id FROM stores WHERE demo)");
        jdbc.update("""
                WITH gone AS (DELETE FROM stores WHERE demo RETURNING owner_id)
                DELETE FROM users WHERE id IN (SELECT owner_id FROM gone)
                  AND email LIKE 'demo-showcase-%@jeparla.invalid'
                """);
        audit.record("DEMO_SHOWCASE_REMOVED", AuditTargetType.CATALOG, null, null, null,
                "{\"stores\":" + before.stores() + ",\"products\":" + before.products() + "}");
        return counts();
    }

    private DemoShowcaseDto counts() {
        Long stores = jdbc.queryForObject("SELECT count(*) FROM stores WHERE demo", Long.class);
        Long products = jdbc.queryForObject(
                "SELECT count(*) FROM products p JOIN stores s ON s.id = p.store_id WHERE s.demo", Long.class);
        return new DemoShowcaseDto(stores == null ? 0 : stores, products == null ? 0 : products);
    }

    private static String script() {
        try {
            return new ClassPathResource(SCRIPT).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
