package az.jeparla.store;

/** {@code GET /stores?service=}: stores that say they repair jewelry, buy gold, silver or diamonds or make jewelry. */
public enum JewelerServiceFilter {
    REPAIR,
    BUY,
    MAKE;

    boolean matches(Store store) {
        return switch (this) {
            case REPAIR -> !store.getRepairs().isEmpty();
            case BUY -> !store.getBuys().isEmpty();
            case MAKE -> !store.getMakes().isEmpty();
        };
    }
}
