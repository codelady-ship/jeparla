package az.jeparla.sample.dto;

import az.jeparla.store.SellerKind;

/** What the chat of a take-over link starts with: the store's own public data and its number to confirm. */
public record SampleInviteDto(String slug, String name, SellerKind sellerKind, String city, String address,
        String whatsapp, long productCount) {
}
