package az.jeparla.sample.dto;

import az.jeparla.sample.SampleStatus;
import java.util.List;

/**
 * @param slug       the address to import to: the page's own, or a free one for a new page
 * @param otherSlug  a free address in case the admin says it is another store; null when that cannot be
 * @param name       the store that was found, or null
 * @param page       what the found page has now, in the form of an import; null without one
 * @param products   the ids of its products, in the order of {@code page}
 */
public record SampleMatchDto(State state, String slug, String otherSlug, String name, Long id, SampleStatus status,
        SampleImportRequest.Store page, List<Long> products) {

    public enum State {
        /** Nothing like it: a new page. */
        NEW,
        /** The same store is in the list: its page is completed. */
        SAME,
        /** A page of the list has the name but another number or Instagram, or the other way round: ask. */
        UNSURE,
        /** A store with this name is on the site itself, with other contacts: ask. */
        JOINED_NAME,
        /** This store is on the site itself: its products are its own business. */
        JOINED
    }
}
