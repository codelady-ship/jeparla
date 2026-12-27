package az.jeparla.merchant.dto;

import az.jeparla.store.VideoSharing;
import jakarta.validation.constraints.NotNull;

/** {@code PUT /merchant/store/video-sharing} (#611): TOLD (the notice was shown) or DECLINED. */
public record VideoSharingRequest(@NotNull VideoSharing answer) {
}
