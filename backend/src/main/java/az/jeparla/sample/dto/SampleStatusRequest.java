package az.jeparla.sample.dto;

import jakarta.validation.constraints.NotNull;

/**
 * @param open  show the page on the site, or hide it
 * @param draft with {@code open: false}: the page is unfinished again, so the next import may open it (undoing an
 *              import, #686); a page hidden without it stays hidden. Not for a single product.
 */
public record SampleStatusRequest(@NotNull Boolean open, Boolean draft) {
}
