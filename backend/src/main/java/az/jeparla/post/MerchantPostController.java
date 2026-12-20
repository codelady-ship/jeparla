package az.jeparla.post;

import az.jeparla.auth.CurrentUser;
import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.common.ratelimit.RateLimitService;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.post.MerchantPostService.Published;
import az.jeparla.post.dto.PostMediaOrderRequest;
import az.jeparla.post.dto.StorePostDto;
import az.jeparla.post.dto.StorePostRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Posts on the seller's store profile (#349): MERCHANT only, always the store of the signed-in user. */
@RestController
@RequestMapping("/api/v1/merchant/store/posts")
@PreAuthorize("hasRole('MERCHANT')")
@Tag(name = "Merchant: store posts", description = "Photos and short videos on the own store profile (MERCHANT)")
public class MerchantPostController {

    private final MerchantPostService posts;
    private final RateLimitService rateLimits;

    public MerchantPostController(MerchantPostService posts, RateLimitService rateLimits) {
        this.posts = posts;
        this.rateLimits = rateLimits;
    }

    @GetMapping
    @Operation(summary = "The store's posts, newest first")
    public List<StorePostDto> list() {
        return posts.list();
    }

    @PostMapping("/uploads")
    @Operation(summary = "Presigned upload URL for one file of a post",
            description = "A JPEG, PNG or WebP photo of at most 15 MB, or an MP4 (H.264) video of at most 30 MB. "
                    + "Same rate limits as a product photo upload. 400 merchant.post_media_type, post_photo_size, "
                    + "post_video_size; 409 merchant.post_quota, post_video_quota, post_upload_limit; 429 over the "
                    + "daily upload limit of the store.")
    public ImageUploadDto upload(@Valid @RequestBody ImageUploadRequest request) {
        rateLimits.check(RateLimitPolicy.IMAGE_UPLOAD_ACCOUNT, "user:" + CurrentUser.id());
        return posts.upload(request);
    }

    @PostMapping
    @Operation(summary = "Publish a post from uploads: 1 to 10 photos or one video (15 to 60 s)",
            description = "Every staged file is checked before anything is public. 201 published; 200 when the "
                    + "first key is already published (double submit). 400 merchant.post_media_mix (photos and a "
                    + "video, or two videos), post_photo_limit, post_media_key, post_media_missing, post_media_type, "
                    + "post_photo_size, post_video_size, post_video_duration, post_poster; 409 merchant.post_quota, "
                    + "post_video_quota.")
    public ResponseEntity<StorePostDto> create(@Valid @RequestBody StorePostRequest request) {
        rateLimits.check(RateLimitPolicy.STORE_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
        Published result = posts.create(request);
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.post());
    }

    @PutMapping("/{id}/media/order")
    @Operation(summary = "Order the photos of a post",
            description = "Every media id of the post exactly once (400 merchant.post_order). 403 for another "
                    + "store's post, 404 for a missing one.")
    public StorePostDto reorder(@PathVariable long id, @Valid @RequestBody PostMediaOrderRequest request) {
        rateLimits.check(RateLimitPolicy.STORE_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
        return posts.reorder(id, request);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a post and its files",
            description = "204 deleted; 403 for another store's post, 404 for a missing one.")
    public ResponseEntity<Void> delete(@PathVariable long id) {
        rateLimits.check(RateLimitPolicy.STORE_CHANGE_ACCOUNT, "user:" + CurrentUser.id());
        posts.delete(id);
        return ResponseEntity.noContent().build();
    }
}
