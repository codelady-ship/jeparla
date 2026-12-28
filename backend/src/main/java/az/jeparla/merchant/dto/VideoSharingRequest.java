package az.jeparla.merchant.dto;

import az.jeparla.store.VideoSharing;
import jakarta.validation.constraints.NotNull;

/**
 * {@code PUT /merchant/store/video-sharing} (#611): TOLD (the notice was shown) or DECLINED.
 *
 * @param automatic true when the page reports that the notice was seen, not a tap of the seller: it never replaces an
 *                  answer that is there already (#621)
 */
public record VideoSharingRequest(@NotNull VideoSharing answer, Boolean automatic) {
}
