package az.jeparla.ai;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.common.storage.ImageProbe;
import az.jeparla.common.storage.ImageProbe.ImageInfo;
import az.jeparla.common.storage.ObjectStorage;
import az.jeparla.product.Audience;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Starter set of the AI model library (#315): three AI-made women (not real people, docs/credits.md) whose
 * reference photos ship in {@code resources/ai/models/}. Soon after the start, an <b>empty</b> library gets them, with
 * the photos in the public bucket under the same keys as the admin's uploads.
 *
 * <p>A model is never deleted, only deactivated, so "no row at all" means the library was never used: whatever the
 * admin renames, deactivates or removes afterwards is never restored or overwritten, and a library the admin filled
 * first is left alone. When the storage or the database is not ready, everything is rolled back and tried again.
 */
@Component
public class AiModelStarterLibrary {

    /** A model of the starter set and its photo. */
    record Starter(String name, SkinTone skinTone, ModelStyle style, String file) {
    }

    static final List<Starter> STARTERS = List.of(
            new Starter("Aylin", SkinTone.LIGHT, ModelStyle.CLASSIC, "starter-light.jpg"),
            new Starter("Nərmin", SkinTone.MEDIUM, ModelStyle.EVENING, "starter-medium.jpg"),
            new Starter("Səbinə", SkinTone.DARK, ModelStyle.MINIMAL, "starter-dark.jpg"));

    static final String ORIGIN = "Vheer, Text to Image, 2026-11-08";

    /** Advisory lock key: instances that start together fill the library once. */
    private static final long LOCK = 0x41495F4D4F444CL;

    private static final Logger log = LoggerFactory.getLogger(AiModelStarterLibrary.class);

    private final AiModelRepository models;
    private final ObjectStorage storage;
    private final AuditService audit;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final Clock clock;
    private volatile boolean done;

    AiModelStarterLibrary(AiModelRepository models, ObjectStorage storage, AuditService audit, JdbcTemplate jdbc,
            PlatformTransactionManager transactions, Clock clock,
            @Value("${jeparla.ai.starter-models:true}") boolean enabled) {
        this.models = models;
        this.storage = storage;
        this.audit = audit;
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(transactions);
        this.clock = clock;
        this.done = !enabled;
    }

    /** Runs until it succeeded once in this process; afterwards it does nothing. */
    @Scheduled(initialDelayString = "10s", fixedDelayString = "5m")
    void scheduled() {
        if (done) {
            return;
        }
        try {
            fillIfEmpty();
            done = true;
        } catch (RuntimeException e) {
            log.warn("Starter AI models not added, next try in 5 minutes: {}", e.toString());
        }
    }

    /** Adds the starter models when the library has no model at all; whether it did. */
    boolean fillIfEmpty() {
        List<String> published = new ArrayList<>();
        try {
            return Boolean.TRUE.equals(tx.execute(status -> {
                jdbc.queryForList("SELECT pg_advisory_xact_lock(?)", LOCK);
                if (models.count() > 0) {
                    return false;
                }
                for (int i = 0; i < STARTERS.size(); i++) {
                    add(STARTERS.get(i), i, published);
                }
                log.info("Added {} starter AI models to the empty library", STARTERS.size());
                return true;
            }));
        } catch (RuntimeException e) {
            published.forEach(this::deletePublic);
            throw e;
        }
    }

    private void add(Starter starter, int index, List<String> published) {
        byte[] photo = photo(starter);
        ImageInfo info = ImageProbe.probe(photo)
                .orElseThrow(() -> new IllegalStateException("Not an image: " + starter.file()));
        Instant now = clock.instant();
        AiModel model = models.save(new AiModel(starter.name(), Audience.WOMEN, starter.skinTone(), starter.style(),
                ORIGIN, (index + 1) * 10, now));
        model.setDefault(index == 0, now);
        models.flush();
        String key = "ai-models/" + model.getId() + "/" + UUID.randomUUID() + "."
                + AiStudioService.extension(info.contentType());
        model.addImage(new AiModelImage(key, ModelPose.HALF_PORTRAIT, info.contentType(), info.width(), info.height(),
                photo.length, 0));
        models.flush();
        audit.record("AI_MODEL_CREATED", AuditTargetType.CATALOG, model.getId(), model.getName(), null,
                "{\"starter\":true}");
        publish(key, photo, info.contentType(), published);
    }

    /** Into the public bucket the way an approved AI result goes there: a private object, copied, then deleted. */
    private void publish(String key, byte[] photo, String contentType, List<String> published) {
        storage.putPrivate(key, photo, contentType);
        published.add(key);
        storage.publishPrivate(key, key);
        try {
            storage.deletePrivate(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete the private copy {}: {}", key, e.toString());
        }
    }

    static byte[] photo(Starter starter) {
        try (InputStream in = AiModelStarterLibrary.class.getResourceAsStream("/ai/models/" + starter.file())) {
            if (in == null) {
                throw new IllegalStateException("Missing starter model photo " + starter.file());
            }
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private void deletePublic(String key) {
        try {
            storage.delete(key);
        } catch (RuntimeException e) {
            log.warn("Could not delete stored object {}: {}", key, e.toString());
        }
    }
}
