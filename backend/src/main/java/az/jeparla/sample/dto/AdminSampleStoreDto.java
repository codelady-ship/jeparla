package az.jeparla.sample.dto;

import az.jeparla.common.dto.LocalizedTextDto;
import az.jeparla.sample.SampleHidden;
import az.jeparla.sample.SampleRequestKind;
import az.jeparla.sample.SampleStatus;
import az.jeparla.store.StoreStatus;
import java.time.Instant;
import java.util.List;

/**
 * A sample store as the admin sees it, with the page as it will look.
 *
 * @param products      every product, also those the page leaves out
 * @param linkExpiresAt when the open take-over link stops working, or null without one
 */
public record AdminSampleStoreDto(long id, SampleStatus status, String whatsapp, SampleStoreDto page,
        List<Product> products, Instant linkExpiresAt, Claim claim, List<Request> requests) {

    /**
     * @param image    its first photo, or null while it has none
     * @param hiddenBy why the page does not show it, or null when it does
     */
    public record Product(long id, String ref, LocalizedTextDto name, String image, SampleHidden hiddenBy) {
    }

    /**
     * The store that used the link.
     *
     * @param phone     the number its owner signed up with
     * @param samePhone whether every number it gave is the one the sample was prepared with; null when the sample has
     *                  no number. The numbers are typed, not confirmed: a match does not prove who used the link
     */
    public record Claim(Long storeId, String storeName, StoreStatus storeStatus, String phone, String whatsapp,
            Boolean samePhone, Instant claimedAt) {
    }

    public record Request(long id, SampleRequestKind kind, String phone, String note, Instant createdAt) {
    }
}
