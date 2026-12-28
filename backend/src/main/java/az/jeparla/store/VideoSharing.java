package az.jeparla.store;

/**
 * What a store said about Jeparla sharing videos of its pieces (#611). No value on the store means the seller was
 * never told, so nothing may be shared.
 */
public enum VideoSharing {
    /** The seller read the notice and did not object. */
    TOLD,
    /** The seller does not want it. */
    DECLINED
}
