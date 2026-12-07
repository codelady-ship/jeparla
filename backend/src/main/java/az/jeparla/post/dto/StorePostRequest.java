package az.jeparla.post.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * Publishes a store post ({@code POST /api/v1/merchant/store/posts}, #349) from uploads of
 * {@code POST /api/v1/merchant/store/posts/uploads}: one to ten photo keys in display order, or exactly one video
 * key. The list may be one longer than the photo limit so the API, not the validator, answers
 * {@code merchant.post_photo_limit}.
 *
 * @param posterKey   a photo upload shown before the video plays (a frame the browser captured); only with a video
 * @param caption     optional, at most {@value #MAX_CAPTION} characters; blank means none
 * @param aiGenerated the photos or the video were generated or edited with AI (labelled on the store page)
 */
public record StorePostRequest(
        @NotEmpty @Size(max = 20) List<@NotBlank @Size(max = 200) String> keys,
        @Size(max = 200) String posterKey,
        @Size(max = MAX_CAPTION) String caption,
        Boolean aiGenerated) {

    public static final int MAX_CAPTION = 300;

    /** Absent means not AI-generated. */
    public boolean isAiGenerated() {
        return Boolean.TRUE.equals(aiGenerated);
    }
}
