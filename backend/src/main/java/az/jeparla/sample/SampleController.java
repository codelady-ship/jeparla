package az.jeparla.sample;

import az.jeparla.common.net.IpAddresses;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.sample.dto.SampleInviteDto;
import az.jeparla.sample.dto.SamplePublicRequest;
import az.jeparla.sample.dto.SampleStoreDto;
import az.jeparla.sample.dto.SampleTokenRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Public endpoints of the sample store pages (#646). Not cached by a CDN: a page that is taken down is gone at once. */
@RestController
@RequestMapping("/api/v1/sample-stores")
@Tag(name = "Sample stores", description = "Pages prepared from a store's Instagram posts before the store joins")
public class SampleController {

    private final SampleService samples;
    private final RateLimitService rateLimits;

    public SampleController(SampleService samples, RateLimitService rateLimits) {
        this.samples = samples;
        this.rateLimits = rateLimits;
    }

    @GetMapping
    @Operation(summary = "Sample pages with their products",
            description = "Never part of /stores, /products, search or any price figure.")
    public List<SampleStoreDto> list() {
        return samples.list();
    }

    @GetMapping("/{slug}")
    @Operation(summary = "One sample page", description = "404 when it is hidden or the store's own page is public.")
    public SampleStoreDto bySlug(@PathVariable String slug) {
        return samples.bySlug(slug);
    }

    @GetMapping("/{slug}/waiting")
    @Operation(summary = "Prepared products an approved store has not finished yet",
            description = "Shown on the store's own page as on the sample page, until each is published. Empty for any"
                    + " other address.")
    public List<SampleStoreDto.Product> waiting(@PathVariable String slug) {
        return samples.waiting(slug);
    }

    @PostMapping("/{slug}/requests")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "\"This is my store\" or \"remove this page\"", description = "Reaches the admins.")
    public void request(@PathVariable String slug, @Valid @RequestBody SamplePublicRequest body,
            HttpServletRequest request) {
        rateLimits.check(RateLimitPolicy.SAMPLE_REQUEST_IP, IpAddresses.rateLimitKey(request.getRemoteAddr()));
        samples.request(slug, body);
    }

    @PostMapping("/invite")
    @Operation(summary = "The page a take-over link belongs to", description = "Does not use the link up.")
    public SampleInviteDto invite(@Valid @RequestBody SampleTokenRequest body, HttpServletRequest request) {
        rateLimits.check(RateLimitPolicy.SAMPLE_LINK_IP, IpAddresses.rateLimitKey(request.getRemoteAddr()));
        return samples.invite(body.token());
    }
}
