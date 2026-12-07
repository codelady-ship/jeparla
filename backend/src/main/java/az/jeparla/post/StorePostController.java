package az.jeparla.post;

import az.jeparla.common.dto.PageDto;
import az.jeparla.common.web.CachePolicy;
import az.jeparla.post.dto.StorePostDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Posts on a public store profile (#349). Anonymous, cacheable by a CDN. */
@RestController
@Validated
@RequestMapping("/api/v1/stores/{slug}/posts")
@Tag(name = "Catalog: stores", description = "APPROVED stores only")
public class StorePostController {

    private final StorePostCatalogService posts;

    public StorePostController(StorePostCatalogService posts) {
        this.posts = posts;
    }

    @GetMapping
    @Operation(summary = "Posts of a store", description = "Photos and short videos the store published, newest "
            + "first (#349).")
    @ApiResponse(responseCode = "200", description = "Page of posts")
    @ApiResponse(responseCode = "400", description = "Invalid parameter")
    @ApiResponse(responseCode = "404", description = "Unknown or not approved store")
    public ResponseEntity<PageDto<StorePostDto>> list(@PathVariable String slug,
            @Parameter(description = "Zero-based page") @RequestParam(defaultValue = "0") @Min(0) @Max(10_000) int page,
            @Parameter(description = "Posts per page")
            @RequestParam(defaultValue = "" + StorePostCatalogService.DEFAULT_SIZE) @Min(1)
            @Max(StorePostCatalogService.MAX_SIZE) int size) {
        return ResponseEntity.ok().cacheControl(CachePolicy.CATALOG).body(posts.posts(slug, page, size));
    }
}
