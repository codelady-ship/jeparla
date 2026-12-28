package az.jeparla.merchant;

import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.common.storage.ObjectStorage.PresignedDownload;
import az.jeparla.merchant.dto.DraftDtos.DraftDto;
import java.time.Duration;
import org.springframework.stereotype.Component;

/** Photo drafts (#129) to DTOs, with a short-lived link to the private photo. */
@Component
class DraftViews {

    static final Duration VIEW_TTL = Duration.ofMinutes(15);

    private final ObjectStorage storage;

    DraftViews(ObjectStorage storage) {
        this.storage = storage;
    }

    DraftDto draft(ProductDraft draft) {
        PresignedDownload view = draft.getImageKey() == null ? null : storage.presignPrivateDownload(draft.getImageKey(), draft.getContentType(),
                "draft-" + draft.getId() + draft.getImageKey().substring(draft.getImageKey().lastIndexOf('.')),
                VIEW_TTL);
        return new DraftDto(draft.getId(), draft.getSource().name(), view == null ? null : view.url(),
                view == null ? null : view.expiresAt(), draft.getWidth(),
                draft.getHeight(), draft.getPdfPage(), draft.getSuggestedName(),
                draft.getSuggestedPrice() == null ? null : draft.getSuggestedPrice().toPlainString(),
                draft.getSuggestedWeight() == null ? null : draft.getSuggestedWeight().toPlainString(),
                draft.getPageText(), draft.getCreatedAt());
    }
}
