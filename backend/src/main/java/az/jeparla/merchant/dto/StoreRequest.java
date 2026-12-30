package az.jeparla.merchant.dto;

import az.jeparla.auth.AzMobilePhone;
import az.jeparla.store.LegalType;
import az.jeparla.store.SellerKind;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Store application, the store step of the /sell wizard ({@code POST /api/v1/merchant/stores}). Same rules
 * as {@code storeStep} in frontend/src/lib/seller/schemas.ts.
 *
 * @param sellerKind the wizard question "Do you sell official jewelry (gold, silver, platinum, diamonds)?"
 *                   (#128): yes = PRECIOUS, no, bijouterie or handmade = FASHION, both = MIXED
 * @param codeAccepted the wizard checkbox "I accept the seller code of conduct" (#107); true records the
 *                   acceptance of the current version, anything else leaves it to the cabinet
 * @param taxId      the VOEN, 10 digits, optional for every kind of store (#638); blank means none
 * @param sampleToken the token of a take-over link (#646), or null; never logged
 */
public record StoreRequest(
        @NotBlank @Size(min = 2, max = 80) String name,
        @NotBlank @Size(max = 32) @AzMobilePhone String whatsapp,
        @Size(max = 32) @AzMobilePhone String phone,
        @NotBlank @Size(max = 60) String city,
        @NotBlank @Size(min = 5, max = 200) String address,
        @Size(max = 200) @Pattern(regexp = StoreProfileRequest.SOCIAL) String social,
        @Size(max = 1000) String description,
        @Size(max = 200) String openingHours,
        @NotNull LegalType legalType,
        @Pattern(regexp = "^([0-9]{10})?$") String taxId,
        @NotNull SellerKind sellerKind,
        Boolean codeAccepted,
        @Size(max = 128) String sampleToken) {

    /** The VOEN as stored: null when the seller gave none. */
    public String taxIdOrNull() {
        return taxId == null || taxId.isEmpty() ? null : taxId;
    }

    /** Numbers, the VOEN, the address and the token stay out of logs and error texts (#657). */
    @Override
    public String toString() {
        return "StoreRequest[name=" + name + ", city=" + city + ", legalType=" + legalType + ", sellerKind="
                + sellerKind + ", codeAccepted=" + codeAccepted + ", whatsapp=***, phone=***, address=***, taxId=***,"
                + " sampleToken=***]";
    }
}
