package az.jeparla.post.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * New order of the photos of a post ({@code PUT /api/v1/merchant/store/posts/{id}/media/order}, #349): every media id
 * of the post exactly once, first shown first.
 */
public record PostMediaOrderRequest(@NotEmpty @Size(max = 20) List<@NotNull Long> mediaIds) {
}
