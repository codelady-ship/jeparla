package az.jeparla.admin;

import az.jeparla.admin.dto.AdminIntakeDetailDto;
import az.jeparla.admin.dto.AdminIntakeDto;
import az.jeparla.admin.dto.PhotosDoneRequest;
import az.jeparla.admin.dto.StudioPhotoRequest;
import az.jeparla.common.dto.PageDto;
import az.jeparla.merchant.MerchantImageService;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Catalog intake: the stores whose uploads wait for the Jeparla team. ADMIN only. */
@RestController
@RequestMapping("/api/v1/admin/intake")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: intake", description = "Stores whose uploads wait, with their deadline (ADMIN)")
public class AdminIntakeController {

    private final AdminIntakeService intake;
    private final MerchantImageService images;

    public AdminIntakeController(AdminIntakeService intake, MerchantImageService images) {
        this.images = images;
        this.intake = intake;
    }

    @GetMapping
    @Operation(summary = "Stores with waiting uploads, the longest waiting first",
            description = "Also stores that are not approved or verified yet: their uploads are private drafts.")
    public PageDto<AdminIntakeDto> queue(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return intake.queue(page, size);
    }

    @GetMapping("/{storeId}")
    @Operation(summary = "The waiting photos and products of one store, with everything the seller entered")
    public AdminIntakeDetailDto store(@PathVariable long storeId) {
        return intake.store(storeId);
    }

    @PostMapping("/{storeId}/photos-done")
    @Operation(summary = "The single photos uploaded until a time are prepared: they leave the queue",
            description = "Changes nothing about products: those leave with a review or store decision. Audited. 403 "
                    + "for the admin's own store.")
    public AdminIntakeDetailDto photosDone(@PathVariable long storeId, @Valid @RequestBody PhotosDoneRequest request) {
        return intake.photosDone(storeId, request.until());
    }

    @PostMapping("/products/{productId}/images/uploads")
    @Operation(summary = "Presigned upload URL for a studio photo of a waiting product (JPEG, PNG or WebP, up to 15 MB)",
            description = "409 merchant.not_waiting unless the product is a draft or in review; 403 for the admin's own "
                    + "store.")
    public ImageUploadDto studioUpload(@PathVariable long productId, @Valid @RequestBody ImageUploadRequest request) {
        return images.studioUpload(productId, request);
    }

    @PostMapping("/products/{productId}/images")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Put the uploaded studio photo in front of the seller's photos",
            description = "The product keeps its status: it is approved or returned like any other. Audited.")
    public void attachStudio(@PathVariable long productId, @Valid @RequestBody StudioPhotoRequest request) {
        images.attachStudio(productId, request.key().strip(), request.aiGenerated());
    }
}
