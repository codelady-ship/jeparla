package az.jeparla.clip;

import az.jeparla.clip.ClipQueue.Job;
import az.jeparla.common.storage.ObjectStorage;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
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
 * Films every approved product (#516), one at a time, on a low-priority thread of its own: a clip takes a minute or
 * two, and the other scheduled jobs must not wait for it. The clip has the same access rules as the photos (an
 * unguessable key that only a listed product shows). A failure never touches the product.
 */
@Component
public class ClipWorker {

    /** Same limit as a product photo. */
    static final int MAX_PHOTO_BYTES = 15 * 1024 * 1024;
    public static final String CONTENT_TYPE = "video/mp4";

    private static final Logger log = LoggerFactory.getLogger(ClipWorker.class);

    private final ClipProperties properties;
    private final ClipQueue queue;
    private final ClipMaker maker;
    private final ObjectStorage storage;
    private final Clock clock;
    /** No work before this time: the storage, the program or the model was not there. */
    private volatile Instant notBefore = Instant.MIN;
    private final AtomicBoolean running = new AtomicBoolean();
    private final ExecutorService thread = Executors.newSingleThreadExecutor(task -> {
        Thread t = new Thread(task, "product-clips");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });

    ClipWorker(ClipProperties properties, ClipQueue queue, ClipMaker maker, ObjectStorage storage,
            Clock clock) {
        this.properties = properties;
        this.queue = queue;
        this.maker = maker;
        this.storage = storage;
        this.clock = clock;
    }

    @Scheduled(fixedDelay = 30_000, initialDelay = 20_000)
    void scheduled() {
        if (!properties.enabled() || !running.compareAndSet(false, true)) {
            return;
        }
        thread.execute(() -> {
            try {
                run();
            } catch (RuntimeException e) {
                log.warn("Product clip run failed: {}", e.toString());
            } finally {
                running.set(false);
            }
        });
    }

    /** Films all waiting products; returns how many clips were made. */
    int run() {
        queue.releaseStuck();
        if (clock.instant().isBefore(notBefore) || !queue.hasWork()) {
            return 0;
        }
        // Checked before a product is taken: a missing model or program costs no product its attempts.
        if (!maker.prepare()) {
            pause();
            return 0;
        }
        int made = 0;
        try {
            Optional<Job> job;
            while (!Thread.currentThread().isInterrupted() && (job = queue.claim()).isPresent()) {
                if (film(job.get())) {
                    made++;
                }
            }
        } catch (StorageDownException e) {
            // The other products would fail the same way (#423).
            log.warn("Product clips stop for a while: {}", e.getMessage());
            pause();
        } finally {
            maker.release();
        }
        return made;
    }

    private void pause() {
        notBefore = clock.instant().plus(ClipQueue.RETRY_AFTER);
    }

    private boolean film(Job job) {
        long started = System.nanoTime();
        String name = UUID.randomUUID() + ".mp4";
        String key = "products/" + job.storeId() + "/" + job.productId() + "/clip/" + name;
        try {
            byte[] clip = maker.make(photos(job));
            publish(key, "clips/" + name, clip);
            Optional<ClipQueue.Replaced> replaced = queue.ready(job, key, clip.length);
            if (replaced.isEmpty()) {
                discard(key);
                return false;
            }
            if (replaced.get().key() != null) {
                discard(replaced.get().key());
            }
            log.info("Clip of product {} made in {} s", job.productId(),
                    (System.nanoTime() - started) / 1_000_000_000);
            return true;
        } catch (StorageDownException e) {
            queue.postpone(job.productId());
            throw e;
        } catch (IOException | RuntimeException e) {
            if (Thread.currentThread().isInterrupted()) {
                // The API is stopping (a deploy); releaseStuck picks the product up if this no longer gets through.
                queue.postpone(job.productId());
                return false;
            }
            log.warn("Clip of product {} failed: {}", job.productId(), e.toString());
            queue.failed(job.productId());
            return false;
        }
    }

    private List<byte[]> photos(Job job) throws IOException {
        List<byte[]> photos = new ArrayList<>();
        for (String key : job.storageKeys()) {
            Optional<byte[]> photo;
            try {
                photo = storage.readPublic(key, MAX_PHOTO_BYTES);
            } catch (RuntimeException e) {
                throw new StorageDownException(e);
            }
            photos.add(photo.orElseThrow(() -> new IOException("a photo is not in the public bucket")));
        }
        return photos;
    }

    private void publish(String key, String privateKey, byte[] clip) {
        try {
            storage.putPrivate(privateKey, clip, CONTENT_TYPE);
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
        try {
            storage.delete(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete the clip {}: {}", key, e.toString());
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
