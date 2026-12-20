package az.jeparla.merchant.dto;

import az.jeparla.store.StoreBranch;
import java.util.List;
import az.jeparla.auth.AzMobilePhone;
import az.jeparla.store.InstagramHandle;
import az.jeparla.store.SellerKind;
import az.jeparla.store.StoreServiceKind;
import az.jeparla.store.dto.MadeToOrderDto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.Set;

/**
 * Store profile ({@code PUT /api/v1/merchant/store}), {@code profileSchema} in
 * frontend/src/lib/merchant/schemas.ts. The slug stays, so shared links keep working.
 *
 * <p>{@code taxId} (#469): the VOEN; absent keeps it, empty removes it (bijouterie only). A wrong number is 400
 * {@code merchant.tax_id_invalid} ({@link az.jeparla.store.TaxId}). The legal form follows a new number, and documents
 * approved for the old one go back to review.
 *
 * <p>Location for "near me" (#116), optional: a Google Maps or Yandex Maps link ({@code mapLink}) or the
 * coordinates themselves; both absent keeps the saved location. Rounded to 6 decimals.
 *
 * <p>{@code splitLaborMarkup} (#104): the product page shows labor and the store's markup as two lines
 * (true) or as one line (false, the default); absent keeps the saved choice.
 *
 * <p>{@code services} and {@code returnPolicy} (#174): what the store says it offers and its return terms;
 * absent keeps the saved ones, an empty set or text clears them.
 *
 * <p>{@code madeToOrder} (#108): absent keeps the saved answer, {@code offered: null} clears it.
 *
 * <p>{@code legalName} (#249, ET 5.3): the seller's registered name; when set, the store page shows it with the
 * legal form and the VOEN. Absent keeps it, empty clears it.
 *
 * <p>{@code instagram} (#349): {@code @handle} or a profile link on instagram.com
 * ({@link az.jeparla.store.InstagramHandle}); anything else is 400 {@code merchant.instagram_invalid}. Absent keeps
 * the saved handle, empty clears it.
 *
 * <p>{@code jewelerServices} (V81): what the store buys and repairs and the public repair contact; absent keeps the
 * saved ones.
 *
 * <p>{@code contactName} and {@code branches} (#474): the manager at the main address and the store's other addresses,
 * all public; absent keeps them, an empty text or list clears them.
 */
public record StoreProfileRequest(
        @NotBlank @Size(min = 2, max = 80) String name,
        @NotBlank @Size(max = 32) @AzMobilePhone String whatsapp,
        @Size(max = 32) @AzMobilePhone String phone,
        @NotBlank @Size(max = 60) String city,
        @NotBlank @Size(min = 5, max = 200) String address,
        @Size(max = 200) @Pattern(regexp = SOCIAL) String social,
        @Size(max = 1000) String description,
        @Size(max = 200) String openingHours,
        @NotNull SellerKind sellerKind,
        @Size(max = 2000) String mapLink,
        @DecimalMin("-90") @DecimalMax("90") @Digits(integer = 2, fraction = 8) BigDecimal latitude,
        @DecimalMin("-180") @DecimalMax("180") @Digits(integer = 3, fraction = 8) BigDecimal longitude,
        Boolean splitLaborMarkup,
        Set<StoreServiceKind> services,
        @Size(max = 500) String returnPolicy,
        @Valid MadeToOrderDto madeToOrder,
        @Size(max = 200) @Pattern(regexp = LEGAL_NAME) String legalName,
        @Size(max = InstagramHandle.MAX_INPUT) String instagram,
        @Valid JewelerServicesForm jewelerServices,
        @Pattern(regexp = "^([0-9]{10})?$") String taxId,
        @Size(max = 80) @Pattern(regexp = LEGAL_NAME) String contactName,
        @Size(max = StoreBranch.MAX) List<@NotNull @Valid StoreBranchForm> branches) {

    /** Empty (clears it) or 2 to 200 characters that are not all spaces (V59). */
    public static final String LEGAL_NAME = "^$|^\\s*\\S.*\\S\\s*$";

    /** An Instagram-style handle or an https link, or empty (frontend {@code social}). */
    public static final String SOCIAL = "^$|^@[\\w.]{2,30}$|^https://\\S+$";
}
