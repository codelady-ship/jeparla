package az.jeparla.store;

/** {@code GET /stores?service=}: stores that say they repair jewelry or buy gold, silver or diamonds (V81). */
public enum JewelerServiceFilter {
    REPAIR,
    BUY;

    boolean matches(Store store) {
        return switch (this) {
            case REPAIR -> !store.getRepairs().isEmpty();
            case BUY -> !store.getBuys().isEmpty();
        };
    }
}
