package az.jeparla.clip;

/** Where the clip of a product photo is ({@code product_images.clip_status}). */
public enum ClipStatus {
    /** Waits for the worker. */
    PENDING,
    RUNNING,
    READY,
    /** Gave up after {@link ClipQueue#MAX_ATTEMPTS} attempts; the photo itself is unaffected. */
    FAILED
}
