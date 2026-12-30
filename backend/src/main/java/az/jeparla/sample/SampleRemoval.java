package az.jeparla.sample;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.sample.SampleRows.StoreRow;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Deletes a sample page for good: an admin asks for it, or it is over ({@link SampleCleanupJob}). */
@Component
class SampleRemoval {

    private final SampleStores samples;
    private final SampleFiles files;
    private final AuditService audit;

    SampleRemoval(SampleStores samples, SampleFiles files, AuditService audit) {
        this.samples = samples;
        this.files = files;
        this.audit = audit;
    }

    /** With the photos, videos and requests. What an approved store took over is its own and stays. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void remove(StoreRow row) {
        if (!samples.everApproved(row.id())) {
            samples.takeBackPhotos(row.id());
        }
        files.deleteAfterCommit(samples.images(row.id()));
        files.deleteVideosAfterCommit(samples.videos(row.id()));
        samples.delete(row.id());
        audit.record("SAMPLE_STORE_DELETED", AuditTargetType.SAMPLE_STORE, row.id(), row.data().name(), null, null);
    }
}
