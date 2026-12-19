package az.jeparla.clip;

import az.jeparla.clip.ClipQueue.Photo;
import az.jeparla.common.storage.ObjectStorage;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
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
 * Films every uploaded product photo, one at a time, on a low-priority thread of its own: a clip takes a minute or
 * two, and the other scheduled jobs must not wait for it. The clip has the same access rules as its photo (an
 * unguessable key that only a listed product shows). A failure never touches the photo.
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
    private final AtomicBoolean running = new AtomicBoolean();
    private final ExecutorService thread = Executors.newSingleThreadExecutor(task -> {
        Thread t = new Thread(task, "photo-clips");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });

    ClipWorker(ClipProperties properties, ClipQueue queue, ClipMaker maker, ObjectStorage storage) {
        this.properties = properties;
        this.queue = queue;
        this.maker = maker;
        this.storage = storage;
    }

    @Scheduled(fixedDelay = 10_000, initialDelay = 20_000)
    void scheduled() {
        if (!properties.enabled() || !running.compareAndSet(false, true)) {
            return;
        }
        thread.execute(() -> {
            try {
                run();
            } catch (RuntimeException e) {
                log.warn("Photo clip run failed: {}", e.toString());
            } finally {
                running.set(false);
            }
        });
    }

    /** Films all waiting photos; returns how many clips were made. */
    int run() {
        queue.releaseStuck();
        // Checked before a photo is taken: a missing model or program costs no photo its attempts.
        if (!queue.hasWork() || !maker.prepare()) {
            return 0;
        }
        int made = 0;
        try {
            Optional<Photo> photo;
            while (!Thread.currentThread().isInterrupted() && (photo = queue.claim()).isPresent()) {
                if (film(photo.get())) {
                    made++;
                }
            }
        } finally {
            maker.release();
        }
        return made;
    }

    private boolean film(Photo photo) {
        long started = System.nanoTime();
        String name = UUID.randomUUID() + ".mp4";
        String key = "products/" + photo.storeId() + "/" + photo.productId() + "/clip/" + name;
        String privateKey = "clips/" + name;
        try {
            byte[] source = storage.readPublic(photo.storageKey(), MAX_PHOTO_BYTES)
                    .orElseThrow(() -> new IOException("the photo is not in the public bucket"));
            byte[] clip = maker.make(source);
            storage.putPrivate(privateKey, clip, CONTENT_TYPE);
            try {
                storage.publishPrivate(privateKey, key);
            } finally {
                storage.deletePrivate(privateKey);
            }
            if (!queue.ready(photo, key, clip.length)) {
                storage.delete(key);
                return false;
            }
            log.info("Clip of photo {} made in {} s", photo.imageId(), (System.nanoTime() - started) / 1_000_000_000);
            return true;
        } catch (IOException | RuntimeException e) {
            log.warn("Clip of photo {} failed: {}", photo.imageId(), e.toString());
            queue.failed(photo.imageId());
            return false;
        }
    }

    @PreDestroy
    void stop() {
        thread.shutdownNow();
    }
}
