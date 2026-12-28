package az.jeparla.merchant.dto;

import az.jeparla.store.VideoSharing;
import jakarta.validation.constraints.NotNull;

/**
 * {@code PUT /merchant/store/video-sharing} (#611): TOLD (the notice was shown) or DECLINED.
 *
 * @param onlyIfUnanswered true when the page reports by itself that the notice was shown: an answer the seller gave
 *                         before, also on another device, stays
 */
public record VideoSharingRequest(@NotNull VideoSharing answer, Boolean onlyIfUnanswered) {
}
