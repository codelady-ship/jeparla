package az.jeparla.store;

import java.util.Locale;

/** Plan of a store (#397), set by an admin. It limits nothing: the platform has no payment and no price yet. */
public enum StorePlan {
    FREE,
    PREMIUM;

    /** Key of the plan's name in the message files, e.g. {@code store.plan.free}. */
    public String messageKey() {
        return "store.plan." + name().toLowerCase(Locale.ROOT);
    }
}
