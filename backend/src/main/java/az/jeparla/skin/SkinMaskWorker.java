package az.jeparla.skin;

import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.skin.SkinMaskQueue.Job;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Looks at every AI photo of an approved product (#672) or a prepared page (#742) once, one at a time, on a low-priority thread of its own. A
 * photo without a mask only has no skin tone slider, so a failure is logged and nobody is told.
 */
@Component
public class SkinMaskWorker {

    /** Same limit as a product photo. */
    private static final int MAX_PHOTO_BYTES = 15 * 1024 * 1024;
    private static final String CONTENT_TYPE = "image/png";
    private static final Logger log = LoggerFactory.getLogger(SkinMaskWorker.class);

    private final SkinToneProperties properties;
    private final SkinMaskQueue queue;
    private final SkinMaskMaker maker;
    private final ObjectStorage storage;
    private final Clock clock;
    /** No work before this time: the storage or a model was not there. */
    private volatile Instant notBefore = Instant.MIN;
    private final AtomicBoolean running = new AtomicBoolean();
    private final ExecutorService thread = Executors.newSingleThreadExecutor(task -> {
        Thread t = new Thread(task, "skin-masks");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });

    SkinMaskWorker(SkinToneProperties properties, SkinMaskQueue queue, SkinMaskMaker maker, ObjectStorage storage,
            Clock clock) {
        this.properties = properties;
        this.queue = queue;
        this.maker = maker;
        this.storage = storage;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 40_000)
    void scheduled() {
        if (!properties.enabled() || !running.compareAndSet(false, true)) {
            return;
        }
        thread.execute(() -> {
            try {
                run();
            } catch (RuntimeException e) {
                log.warn("Skin mask run failed: {}", e.toString());
            } finally {
                running.set(false);
            }
        });
    }

    /** Looks at all waiting photos; returns how many got a mask. */
    int run() {
        if (clock.instant().isBefore(notBefore) || !queue.hasWork()) {
            return 0;
        }
        // Checked before a photo is taken: a missing model costs no photo its attempts.
        if (!maker.prepare()) {
            pause();
            return 0;
        }
        int made = 0;
        try {
            Optional<Job> job;
            while (!Thread.currentThread().isInterrupted() && (job = queue.claim()).isPresent()) {
                if (look(job.get())) {
                    made++;
                }
            }
        } catch (StorageDownException e) {
            // The other photos would fail the same way.
            log.warn("Skin masks stop for a while: {}", e.getMessage());
            pause();
        } finally {
            maker.release();
        }
        return made;
    }

    private void pause() {
        notBefore = clock.instant().plus(SkinMaskQueue.RETRY_AFTER);
    }

    private boolean look(Job job) {
        long started = System.nanoTime();
        String key = null;
        try {
            Optional<byte[]> mask = maker.make(photo(job));
            if (mask.isPresent()) {
                String name = UUID.randomUUID() + ".png";
                key = job.folder() + "/" + name;
                publish(key, "skin/" + name, mask.get());
            }
            if (!queue.done(job, key)) {
                discard(key);
                return false;
            }
            log.info("Skin of {} photo {}: {} in {} ms", job.source(), job.imageId(), key == null ? "none" : "found",
                    (System.nanoTime() - started) / 1_000_000);
            return key != null;
        } catch (StorageDownException e) {
            queue.postpone(job);
            throw e;
        } catch (IOException | RuntimeException e) {
            discard(key);
            log.warn("Skin mask of {} photo {} failed: {}", job.source(), job.imageId(), e.toString());
            return false;
        }
    }

    private byte[] photo(Job job) throws IOException {
        Optional<byte[]> photo;
        try {
            photo = storage.readPublic(job.storageKey(), MAX_PHOTO_BYTES);
        } catch (RuntimeException e) {
            throw new StorageDownException(e);
        }
        return photo.orElseThrow(() -> new IOException("the photo is not in the public bucket"));
    }

    private void publish(String key, String privateKey, byte[] mask) {
        try {
            storage.putPrivate(privateKey, mask, CONTENT_TYPE);
            try {
                storage.publishPrivate(privateKey, key);
            } finally {
                storage.deletePrivate(privateKey);
            }
        } catch (RuntimeException e) {
            // A copy that succeeded on the server but failed here must not stay behind.
            discard(key);
            throw new StorageDownException(e);
        }
    }

    /** Best effort: a public file left behind is only storage, never shown (no row points at it). */
    private void discard(String key) {
        if (key == null) {
            return;
        }
        try {
            storage.delete(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete the skin mask {}: {}", key, e.toString());
        }
    }

    /** The storage did not answer: not the fault of a photo. */
    private static final class StorageDownException extends RuntimeException {
        StorageDownException(RuntimeException cause) {
            super("the storage does not answer: " + cause, cause);
        }
    }

    @PreDestroy
    void stop() {
        thread.shutdownNow();
    }
}
