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
 * Starter sets of the AI model library: AI-made people (not real people, docs/credits.md) whose reference photos
 * ship in {@code resources/ai/models/}, with the photos in the public bucket under the same keys as the admin's
 * uploads. The first set (#315), the three women of the home page hero, goes only into an <b>empty</b> library. The
 * second (#498: three women, three men and a girl, ten models in all) is added once to any library that has no
 * model of its origin yet.
 *
 * <p>A model is never deleted, only deactivated, so "no row at all" (or no row of the set's origin) means the set
 * was never added: whatever the admin renames, deactivates or removes afterwards is never restored or overwritten.
 * A set does not take the default of an audience that already has one. When the storage or the database is not
 * ready, everything is rolled back and tried again.
 */
@Component
public class AiModelStarterLibrary {

    /** A model of a starter set and its photo. */
    record Starter(String name, Audience audience, SkinTone skinTone, ModelStyle style, String file) {
    }

    /** A set of starters made with one tool on one day; {@code onlyIntoEmpty} for the first set. */
    record StarterSet(String origin, boolean onlyIntoEmpty, List<Starter> starters) {
    }

    static final String ORIGIN = "Vheer, Text to Image, 2026-11-08";

    static final String SECOND_ORIGIN = "Vheer, Text to Image, 2026-12-21";

    static final List<StarterSet> SETS = List.of(
            new StarterSet(ORIGIN, true, List.of(
                    new Starter("Aylin", Audience.WOMEN, SkinTone.LIGHT, ModelStyle.CLASSIC, "starter-light.jpg"),
                    new Starter("Nərmin", Audience.WOMEN, SkinTone.MEDIUM, ModelStyle.EVENING, "starter-medium.jpg"),
                    new Starter("Səbinə", Audience.WOMEN, SkinTone.DARK, ModelStyle.MINIMAL, "starter-dark.jpg"))),
            new StarterSet(SECOND_ORIGIN, false, List.of(
                    new Starter("Lalə", Audience.WOMEN, SkinTone.MEDIUM_LIGHT, ModelStyle.CLASSIC,
                            "starter-women-medium-light.jpg"),
                    new Starter("Zəhra", Audience.WOMEN, SkinTone.MEDIUM_DARK, ModelStyle.CASUAL,
                            "starter-women-medium-dark.jpg"),
                    new Starter("Gülnar", Audience.WOMEN, SkinTone.LIGHT, ModelStyle.EVENING,
                            "starter-women-light-evening.jpg"),
                    new Starter("Tural", Audience.MEN, SkinTone.MEDIUM_LIGHT, ModelStyle.CLASSIC,
                            "starter-men-medium-light.jpg"),
                    new Starter("Murad", Audience.MEN, SkinTone.LIGHT, ModelStyle.CASUAL, "starter-men-light.jpg"),
                    new Starter("Elvin", Audience.MEN, SkinTone.DARK, ModelStyle.MINIMAL, "starter-men-dark.jpg"),
                    new Starter("Aysu", Audience.KIDS, SkinTone.MEDIUM, ModelStyle.CASUAL,
                            "starter-kids-medium.jpg"))));

    /** Every starter of every set. */
    static final List<Starter> STARTERS = SETS.stream().flatMap(set -> set.starters().stream()).toList();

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

    /** Adds every starter set the library is missing; whether it added any. */
    boolean fillIfEmpty() {
        List<String> published = new ArrayList<>();
        try {
            return Boolean.TRUE.equals(tx.execute(status -> {
                jdbc.queryForList("SELECT pg_advisory_xact_lock(?)", LOCK);
                long existing = models.count();
                boolean empty = existing == 0;
                boolean added = false;
                int index = (int) existing;
                for (StarterSet set : SETS) {
                    boolean missing = set.onlyIntoEmpty() ? empty : !models.existsByOrigin(set.origin());
                    if (!missing) {
                        continue;
                    }
                    for (Starter starter : set.starters()) {
                        add(starter, set.origin(), index++, published);
                    }
                    log.info("Added {} starter AI models ({})", set.starters().size(), set.origin());
                    added = true;
                }
                return added;
            }));
        } catch (RuntimeException e) {
            published.forEach(this::deletePublic);
            throw e;
        }
    }

    private void add(Starter starter, String origin, int index, List<String> published) {
        byte[] photo = photo(starter);
        ImageInfo info = ImageProbe.probe(photo)
                .orElseThrow(() -> new IllegalStateException("Not an image: " + starter.file()));
        Instant now = clock.instant();
        boolean firstOfAudience = !models.hasDefault(starter.audience());
        AiModel model = models.save(new AiModel(starter.name(), starter.audience(), starter.skinTone(),
                starter.style(), origin, (index + 1) * 10, now));
        model.setDefault(firstOfAudience, now);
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
