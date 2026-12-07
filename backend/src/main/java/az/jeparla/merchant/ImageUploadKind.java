package az.jeparla.merchant;

import az.jeparla.product.EvidenceKind;

/**
 * What a presigned upload is for (V21): a gallery photo, one kind of evidence photo (#106), the video (#117) or a
 * file of a store post (#349).
 */
public enum ImageUploadKind {
    GALLERY,
    HALLMARK,
    TAG,
    /** The short product video (#117, V64). */
    VIDEO,
    /** A photo of a store post, or the poster frame of its video (#349, V72); the slot has no product. */
    POST_PHOTO,
    /** The video of a store post (#349, V72); the slot has no product. */
    POST_VIDEO;

    public boolean isPost() {
        return this == POST_PHOTO || this == POST_VIDEO;
    }

    static ImageUploadKind of(EvidenceKind kind) {
        return switch (kind) {
            case HALLMARK -> HALLMARK;
            case TAG -> TAG;
        };
    }
}
