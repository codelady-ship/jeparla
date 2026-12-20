package az.jeparla.store;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/**
 * Another address of a store with the person who answers there (#474, V85). Public and written by the store itself.
 *
 * @param name        what the store calls the branch, or null
 * @param contactName public name of the manager, or null
 * @param phone       E.164
 * @param hasWhatsapp the number also answers on WhatsApp
 */
@Embeddable
public record StoreBranch(
        @Column(name = "name") String name,
        @Column(name = "city", nullable = false) String city,
        @Column(name = "address", nullable = false) String address,
        @Column(name = "contact_name") String contactName,
        @Column(name = "phone", nullable = false) String phone,
        @Column(name = "has_whatsapp", nullable = false) boolean hasWhatsapp) {

    /** Most branches one store may list. */
    public static final int MAX = 30;
}
