package az.jeparla.verification;

import az.jeparla.store.Store;
import org.springframework.stereotype.Component;

/**
 * Sends the store's approved documents back to the admin queue when its VOEN changes (#469): they were approved for
 * the old number, so until an admin looks again the store shows neither the documents badge nor "VOEN checked".
 */
@Component
public class StoreDocumentsRecheck {

    private final VerificationDocumentRepository documents;
    private final VerificationChecks checks;

    StoreDocumentsRecheck(VerificationDocumentRepository documents, VerificationChecks checks) {
        this.documents = documents;
        this.checks = checks;
    }

    /** The caller holds the store's lock. A store without documents keeps its status. */
    public void request(Store store) {
        var ofStore = documents.findByStoreIdAndCheckKindOrderByCreatedAtDesc(store.getId(), CheckKind.DOCUMENTS);
        if (ofStore.stream().noneMatch(d -> d.getStatus() == DocumentStatus.VERIFIED)) {
            return;
        }
        ofStore.stream().filter(d -> d.getStatus() == DocumentStatus.VERIFIED).forEach(VerificationDocument::reopen);
        documents.flush();
        checks.refresh(store);
    }
}
