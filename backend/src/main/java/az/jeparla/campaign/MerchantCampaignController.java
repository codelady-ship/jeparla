package az.jeparla.campaign;

import az.jeparla.campaign.dto.CampaignDto;
import az.jeparla.campaign.dto.CampaignPreviewDto;
import az.jeparla.campaign.dto.CampaignRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Smart Pricing campaigns of the seller's own store (#360). */
@RestController
@RequestMapping("/api/v1/merchant/campaigns")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: campaigns", description = "Discount campaigns of the own store (MERCHANT)")
public class MerchantCampaignController {

    private final MerchantCampaignService campaigns;

    public MerchantCampaignController(MerchantCampaignService campaigns) {
        this.campaigns = campaigns;
    }

    @GetMapping
    @Operation(summary = "The store's campaigns, newest first (the last 200)")
    public List<CampaignDto> list() {
        return campaigns.list();
    }

    @GetMapping("/{id}")
    @Operation(summary = "One campaign", description = "403 for another store's campaign, 404 for a missing one.")
    public CampaignDto get(@PathVariable long id) {
        return campaigns.get(id);
    }

    @PostMapping("/preview")
    @Operation(summary = "The price of every variant on every day of the campaign; saves nothing",
            description = "The same checks of the request as creating it.")
    public CampaignPreviewDto preview(@Valid @RequestBody CampaignRequest request) {
        return campaigns.preview(request);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a campaign; one that starts today changes the prices at once",
            description = "403 for another store's product. 400 merchant.campaign_dates, campaign_discount, "
                    + "campaign_floor, campaign_floor_metal (a metal floor for a bijouterie product); 409 "
                    + "merchant.campaign_overlap (a product is in another campaign on these days), campaign_limit, "
                    + "no_metal_price.")
    public CampaignDto create(@Valid @RequestBody CampaignRequest request) {
        return campaigns.create(request);
    }

    @PostMapping("/{id}/pause")
    @Operation(summary = "Stop a campaign; the seller's own prices come back at once",
            description = "409 merchant.campaign_ended after its last day.")
    public CampaignDto pause(@PathVariable long id) {
        return campaigns.pause(id);
    }

    @PostMapping("/{id}/resume")
    @Operation(summary = "Start a stopped campaign again",
            description = "The days it was stopped count: a daily decrease goes on from today's step. 409 "
                    + "merchant.campaign_ended, campaign_overlap.")
    public CampaignDto resume(@PathVariable long id) {
        return campaigns.resume(id);
    }
}
