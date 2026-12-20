package az.jeparla.interest;

import az.jeparla.common.web.CachePolicy;
import az.jeparla.interest.dto.SiteStatsDto;
import az.jeparla.product.dto.ProductSummaryDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public and the same for everyone (#402). */
@RestController
@Tag(name = "Catalog: interest", description = "Most wanted products and real site totals (public)")
public class PublicInterestController {

    private final PublicInterestService interest;

    public PublicInterestController(PublicInterestService interest) {
        this.interest = interest;
    }

    @GetMapping("/api/v1/products/most-wanted")
    @Operation(summary = "Up to 8 listed products with the most interest in the last 30 days",
            description = "Ordered by different buyers who saved it, put it in the cart or set a price target "
                    + "(at least 3, never the seller); WhatsApp clicks only break ties. No sales and no counts.")
    public ResponseEntity<List<ProductSummaryDto>> mostWanted() {
        return ResponseEntity.ok().cacheControl(CachePolicy.REFERENCE).body(interest.mostWanted());
    }

    @GetMapping("/api/v1/site-stats")
    @Operation(summary = "Approved stores and registered customers",
            description = "Demo and test accounts are not counted. Both null below 10 approved stores.")
    public ResponseEntity<SiteStatsDto> stats() {
        return ResponseEntity.ok().cacheControl(CachePolicy.REFERENCE).body(interest.stats());
    }
}
