package az.jeparla.merchant;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.merchant.dto.DraftImageRequest;
import az.jeparla.merchant.dto.EvidenceAttachRequest;
import az.jeparla.merchant.dto.ImageAttachRequest;
import az.jeparla.merchant.dto.MerchantEvidencePhotoDto;
import az.jeparla.product.EvidenceKind;
import az.jeparla.merchant.dto.ImageOrderRequest;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.merchant.dto.MerchantImageDto;
import az.jeparla.merchant.dto.MerchantProductDto;
import az.jeparla.merchant.dto.MerchantProductRowDto;
import az.jeparla.merchant.dto.MerchantVariantDto;
import az.jeparla.merchant.dto.MerchantVideoDto;
import az.jeparla.merchant.dto.ProductRequest;
import az.jeparla.merchant.dto.StatusChangeRequest;
import az.jeparla.merchant.dto.VariantRequest;
import az.jeparla.merchant.dto.VideoAttachRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Products, variants and photos of the seller's store (#39). Another seller's product is 403, a missing or
 * deleted one 404 (docs/RBAC.md). Changes of existing products are limited per seller (product-change-account, 429).
 */
@RestController
@RequestMapping("/api/v1/merchant/products")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: products", description = "Products, variants, stones and photos of the own store (MERCHANT)")
public class MerchantProductController {

    private final MerchantProductService products;
    private final MerchantImageService images;
    private final MerchantVideoService videos;
    private final RateLimitService rateLimits;

    public MerchantProductController(MerchantProductService products, MerchantImageService images,
            MerchantVideoService videos,
            RateLimitService rateLimits) {
        this.products = products;
        this.images = images;
        this.videos = videos;
        this.rateLimits = rateLimits;
    }

    // ------------------------------------------------------------------ products

    @GetMapping
    @Operation(summary = "The store's products (not deleted), last changed first")
    public List<MerchantProductRowDto> list() {
        return products.list();
    }

    @GetMapping("/{id}")
    public MerchantProductDto get(@PathVariable long id) {
        return products.get(id);
    }

    @PostMapping
    @Operation(summary = "Create a DRAFT product with its variants and stones",
            description = "201 created; 200 when the Idempotency-Key repeats an earlier create of this store; "
                    + "429 over product-create-account.")
    public ResponseEntity<MerchantProductDto> create(@Valid @RequestBody ProductRequest request,
            @RequestHeader(name = IdempotencyKeys.HEADER, required = false) String idempotencyKey) {
        rateLimits.check(RateLimitPolicy.PRODUCT_CREATE_ACCOUNT, "user:" + CurrentUser.id());
        Created<MerchantProductDto> result = products.create(request, IdempotencyKeys.parse(idempotencyKey));
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.body());
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace the product, its stones and variants",
            description = "Variants with an id change, without one are added, missing ones are removed.")
    public MerchantProductDto update(@PathVariable long id, @Valid @RequestBody ProductRequest request) {
        countChange();
        return products.update(id, request);
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Send to review, withdraw, hide or show again")
    public MerchantProductDto changeStatus(@PathVariable long id, @Valid @RequestBody StatusChangeRequest request) {
        countChange();
        return products.changeStatus(id, request.status());
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete (INACTIVE + deleted_at; the row stays)")
    public ResponseEntity<Void> delete(@PathVariable long id) {
        countChange();
        products.delete(id);
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------------------------ variants

    @PostMapping("/{id}/variants")
    public ResponseEntity<MerchantVariantDto> addVariant(@PathVariable long id,
            @Valid @RequestBody VariantRequest request) {
        countChange();
        return ResponseEntity.status(HttpStatus.CREATED).body(products.addVariant(id, request));
    }

    @PutMapping("/{id}/variants/{variantId}")
    public MerchantVariantDto updateVariant(@PathVariable long id, @PathVariable long variantId,
            @Valid @RequestBody VariantRequest request) {
        countChange();
        return products.updateVariant(id, variantId, request);
    }

    @DeleteMapping("/{id}/variants/{variantId}")
    public ResponseEntity<Void> removeVariant(@PathVariable long id, @PathVariable long variantId) {
        countChange();
        products.removeVariant(id, variantId);
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------------------------ photos

    @PostMapping("/{id}/images/uploads")
    @Operation(summary = "Presigned upload URL for one photo (JPEG, PNG or WebP, up to 15 MB)",
            description = "Rate limited per seller (image-upload-account, 429 with Retry-After) and per store per"
                    + " day; 409 merchant.image_limit when attached photos and open uploads reach 8")
    public ImageUploadDto upload(@PathVariable long id, @Valid @RequestBody ImageUploadRequest request) {
        // Counted before anything else: each presign lets the browser write up to 15 MB (#154).
        rateLimits.check(RateLimitPolicy.IMAGE_UPLOAD_ACCOUNT, "user:" + CurrentUser.id());
        return images.upload(id, request);
    }

    @PostMapping("/{id}/images")
    @Operation(summary = "Attach an uploaded photo after checking the stored file",
            description = "201 attached; 200 when the key is already attached. 400 merchant.image_too_small or"
                    + " merchant.image_blurry for a photo the seller has to take again (#398).")
    public ResponseEntity<MerchantImageDto> attach(@PathVariable long id, @Valid @RequestBody ImageAttachRequest request) {
        countChange();
        Created<MerchantImageDto> result = images.attach(id, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.body());
    }

    @PostMapping("/{id}/images/from-draft")
    @Operation(summary = "Make the photo of one of the store's drafts a photo of the product (#109)",
            description = "201 attached; the draft is removed. 403 for another store's draft, 404 when it is gone,"
                    + " 409 merchant.image_limit at 8 photos, 400 merchant.image_too_small or merchant.image_blurry.")
    public ResponseEntity<MerchantImageDto> attachDraft(@PathVariable long id,
            @Valid @RequestBody DraftImageRequest request) {
        countChange();
        Created<MerchantImageDto> result = images.attachDraft(id, request.draftId(), request.altAz(),
                request.tryOnModelId());
        return ResponseEntity.status(HttpStatus.CREATED).body(result.body());
    }

    @PutMapping("/{id}/images/order")
    public MerchantProductDto reorder(@PathVariable long id, @Valid @RequestBody ImageOrderRequest request) {
        countChange();
        return images.reorder(id, request);
    }

    @DeleteMapping("/{id}/images/{imageId}")
    public ResponseEntity<Void> removeImage(@PathVariable long id, @PathVariable long imageId) {
        countChange();
        images.remove(id, imageId);
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------------------------ hallmark and label photos (#106)

    @PostMapping("/{id}/evidence/{kind}/uploads")
    @Operation(summary = "Presigned upload URL for the hallmark (HALLMARK) or label (TAG) photo",
            description = "Same type, size and rate limits as a gallery photo; 409 merchant.evidence_upload_limit with 3 open"
                    + " uploads of the kind, 409 merchant.hallmark_precious_only for a hallmark of a FASHION product")
    public ImageUploadDto uploadEvidence(@PathVariable long id, @PathVariable EvidenceKind kind,
            @Valid @RequestBody ImageUploadRequest request) {
        rateLimits.check(RateLimitPolicy.IMAGE_UPLOAD_ACCOUNT, "user:" + CurrentUser.id());
        return images.uploadEvidence(id, kind, request);
    }

    @PutMapping("/{id}/evidence/{kind}")
    @Operation(summary = "Set the hallmark or label photo from a checked upload (replaces the previous one)",
            description = "201 set; 200 when the key is already the photo of that kind. The photo waits for an admin"
                    + " check (PENDING); an APPROVED product goes back to review.")
    public ResponseEntity<MerchantEvidencePhotoDto> attachEvidence(@PathVariable long id,
            @PathVariable EvidenceKind kind, @Valid @RequestBody EvidenceAttachRequest request) {
        countChange();
        Created<MerchantEvidencePhotoDto> result = images.attachEvidence(id, kind, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.body());
    }

    @DeleteMapping("/{id}/evidence/{kind}")
    @Operation(summary = "Remove the hallmark or label photo (404 when there is none)")
    public ResponseEntity<Void> removeEvidence(@PathVariable long id, @PathVariable EvidenceKind kind) {
        countChange();
        images.removeEvidence(id, kind);
        return ResponseEntity.noContent().build();
    }

    // ------------------------------------------------------------------ short video (#117)

    @PostMapping("/{id}/video/uploads")
    @Operation(summary = "Presigned upload URL for the short video (MP4 with H.264 or WebM, up to 15 s and 8 MB)",
            description = "Same rate limits as a photo upload; 409 merchant.video_quota when the store's other"
                    + " products hold all its videos, 409 merchant.video_upload_limit with 3 open uploads")
    public ImageUploadDto uploadVideo(@PathVariable long id, @Valid @RequestBody ImageUploadRequest request) {
        rateLimits.check(RateLimitPolicy.IMAGE_UPLOAD_ACCOUNT, "user:" + CurrentUser.id());
        return videos.upload(id, request);
    }

    @PutMapping("/{id}/video")
    @Operation(summary = "Set the video from an upload after checking the stored file (replaces the previous one)",
            description = "201 set; 200 when the key is already the video. 400 merchant.video_type for a file that"
                    + " is not MP4 (H.264) or WebM, merchant.video_duration over 15 s or without a readable"
                    + " duration, merchant.video_size over 8 MB. An APPROVED product goes back to review.")
    public ResponseEntity<MerchantVideoDto> attachVideo(@PathVariable long id,
            @Valid @RequestBody VideoAttachRequest request) {
        countChange();
        Created<MerchantVideoDto> result = videos.attach(id, request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.body());
    }

    @DeleteMapping("/{id}/video")
    @Operation(summary = "Remove the video (404 when there is none)")
    public ResponseEntity<Void> removeVideo(@PathVariable long id) {
        countChange();
        videos.remove(id);
        return ResponseEntity.noContent().build();
    }

    /** One change of an existing product, counted before anything else (#388). */
    private void countChange() {
        rateLimits.check(RateLimitPolicy.PRODUCT_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
    }
}
