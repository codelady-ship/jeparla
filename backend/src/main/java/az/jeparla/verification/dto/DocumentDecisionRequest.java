package az.jeparla.verification.dto;

import az.jeparla.verification.RejectReason;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * An admin decision on a document (#40, #138): APPROVE, REJECT or REQUEST_CHANGES. A refusal needs a
 * {@code reason} category; {@code note} is optional free text the seller sees with it (no personal data).
 *
 * @param taxId the store's VOEN the admin compared the document with ({@code AdminDocumentDto.taxId}): an approval of
 *              a store document is refused when the seller changed the number meanwhile
 */
public record DocumentDecisionRequest(
        @NotNull Decision decision,
        RejectReason reason,
        @Size(max = 1000) String note,
        @Pattern(regexp = "^[0-9]{10}$") String taxId) {

    public enum Decision {
        APPROVE,
        REJECT,
        REQUEST_CHANGES
    }
}
