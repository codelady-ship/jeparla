package az.jeparla.interest;

import az.jeparla.interest.dto.SiteStatsDto;
import az.jeparla.product.ProductCatalogService;
import az.jeparla.product.dto.ProductSummaryDto;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What everyone may see of the interest (#402): the products most people wanted, without counts, and site totals. */
@Service
public class PublicInterestService {

    /** Below this many approved stores the totals stay hidden (owner's decision, 2026-12-15). */
    static final int MIN_STORES = 10;
    static final int DAYS = 30;
    static final int SHOWN = 8;
    /** Fewer different buyers than this do not make a product wanted (#456). */
    static final int MIN_BUYERS = 3;
    /** Read more than shown: some products with interest are no longer listed. */
    private static final int READ = 40;
    /** Reserved domains of the demo seed and of test accounts (RFC 2606): never counted. */
    private static final String REAL = "(u.email IS NULL OR u.email !~* '(\\.test|@example\\.(com|org|net))$')";

    private final InterestQueries queries;
    private final ProductCatalogService catalog;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    public PublicInterestService(InterestQueries queries, ProductCatalogService catalog, JdbcTemplate jdbc,
            Clock clock) {
        this.queries = queries;
        this.catalog = catalog;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Listed products that the most different buyers saved, put in the cart or set a price target for. */
    @Transactional(readOnly = true)
    public List<ProductSummaryDto> mostWanted() {
        LocalDate fromDay = LocalDate.now(clock.withZone(InterestService.BAKU)).minusDays(DAYS - 1L);
        List<Long> ids = queries.mostWanted(fromDay.atStartOfDay(InterestService.BAKU).toInstant(), fromDay,
                MIN_BUYERS, READ);
        return catalog.byIds(ids).stream().limit(SHOWN).toList();
    }

    @Transactional(readOnly = true)
    public SiteStatsDto stats() {
        Long stores = jdbc.queryForObject("SELECT count(*) FROM stores s JOIN users u ON u.id = s.owner_id"
                + " WHERE s.status = 'APPROVED' AND " + REAL, Long.class);
        if (stores == null || stores < MIN_STORES) {
            return new SiteStatsDto(null, null);
        }
        // Customers: active accounts that are only buyers.
        Long customers = jdbc.queryForObject("SELECT count(*) FROM users u WHERE u.status = 'ACTIVE' AND " + REAL
                + " AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id"
                + " WHERE ur.user_id = u.id AND r.name IN ('ADMIN', 'MERCHANT'))", Long.class);
        return new SiteStatsDto(stores, customers);
    }
}
