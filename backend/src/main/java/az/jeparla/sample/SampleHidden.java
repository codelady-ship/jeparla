package az.jeparla.sample;

/** Why a product is not on its sample page (V106); null while it is. */
public enum SampleHidden {
    /** An admin hid it; only an admin shows it again. */
    ADMIN,
    /** The last package said it waits for a photo; a package with one shows it again. */
    WAITING
}
