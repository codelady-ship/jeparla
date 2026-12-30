package az.jeparla.sample;

import az.jeparla.admin.AuditService;
import az.jeparla.admin.AuditTargetType;
import az.jeparla.product.Metal;
import az.jeparla.sample.SampleReader.Known;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.ProductRow;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.SampleRows.VideoRow;
import az.jeparla.sample.dto.SampleImportRequest;
import az.jeparla.sample.dto.SampleImportResult;
import az.jeparla.sample.dto.SampleImportResult.Gaps;
import az.jeparla.sample.dto.SampleImportResult.MissingImage;
import az.jeparla.sample.dto.SampleImportResult.MissingVideo;
import az.jeparla.sample.dto.SampleImportResult.Problem;
import az.jeparla.sample.dto.SampleImportResult.State;
import az.jeparla.store.StoreRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Imports a package of sample stores (#646), ADMIN only. The slug of a store and the number of a product are their
 * keys, and a photo or video is known by its SHA-256, so the same package a second time changes nothing. A product or a store
 * that is not in the package stays: removing is the admin's own decision. A product that waits for a photo again is
 * hidden until a package brings one. New pages are not public.
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class SampleImportService {

    private final SampleStores samples;
    private final SampleFiles files;
    private final StoreRepository stores;
    private final AuditService audit;
    private final JdbcTemplate jdbc;

    public SampleImportService(SampleStores samples, SampleFiles files, StoreRepository stores, AuditService audit,
            JdbcTemplate jdbc) {
        this.samples = samples;
        this.files = files;
        this.stores = stores;
        this.audit = audit;
        this.jdbc = jdbc;
    }

    @Transactional
    public SampleImportResult run(SampleImportRequest request) {
        Known known = known();
        Set<String> slugs = new HashSet<>();
        List<SampleImportResult.Store> results = new ArrayList<>();
        for (SampleImportRequest.Store store : request.stores()) {
            results.add(one(store, known, slugs, request));
        }
        return new SampleImportResult(request.dryRun(), results);
    }

    private SampleImportResult.Store one(SampleImportRequest.Store raw, Known known, Set<String> slugs,
            SampleImportRequest request) {
        boolean dryRun = request.dryRun();
        SampleReader reader = new SampleReader(known, request.lenient());
        StoreData data = reader.store(raw);
        List<ProductData> products = reader.products(raw);
        List<Problem> errors = new ArrayList<>(reader.problems());
        Gaps gaps = gaps(products);
        if (data.slug() != null && !slugs.add(data.slug())) {
            errors.add(new Problem(null, "slug", "duplicate"));
        }
        Optional<StoreRow> found = data.slug() == null ? Optional.empty() : samples.lock(data.slug());
        if (found.isPresent() && found.get().claimedAt() != null) {
            return new SampleImportResult.Store(data.slug(), data.name(), State.CLAIMED, products.size(), 0, 0, 0, 0,
                    0, gaps, List.of(), List.of(), List.of());
        }
        if (found.isEmpty() && data.slug() != null && stores.existsBySlug(data.slug())) {
            errors.add(new Problem(null, "slug", "taken"));
        }
        if (!errors.isEmpty()) {
            return new SampleImportResult.Store(raw.slug(), raw.name(), State.FAILED, products.size(), 0, 0, 0, 0,
                    0, gaps, errors, List.of(), List.of());
        }

        boolean changed = found.isPresent() && !found.get().data().equals(data.keepingHoursOf(found.get().data()));
        long id = found.map(StoreRow::id).orElse(0L);
        if (!dryRun) {
            if (found.isEmpty()) {
                id = samples.insert(data);
            } else if (changed) {
                samples.update(id, data);
            }
        }
        Map<String, ProductRow> before = found.isEmpty() ? Map.of() : samples.products(id).stream()
                .collect(Collectors.toMap(p -> p.data().ref(), Function.identity()));
        Map<Long, List<ImageRow>> photos = found.isEmpty() ? Map.of() : samples.images(id).stream()
                .collect(Collectors.groupingBy(ImageRow::productId));
        Map<Long, VideoRow> videos = found.isEmpty() ? Map.of() : samples.videos(id).stream()
                .collect(Collectors.toMap(VideoRow::productId, Function.identity()));
        int added = 0;
        int edited = 0;
        int uploads = 0;
        int videoUploads = 0;
        List<MissingImage> missing = new ArrayList<>();
        List<MissingVideo> missingVideos = new ArrayList<>();
        for (int i = 0; i < products.size(); i++) {
            ProductData product = products.get(i);
            ProductRow old = before.get(product.ref());
            long productId = old == null ? 0 : old.id();
            boolean otherValues = old != null && !old.data().equals(product);
            if (!dryRun && old == null) {
                productId = samples.insertProduct(id, product);
            } else if (!dryRun && otherValues) {
                samples.updateProduct(productId, product);
            }
            boolean waits = raw.products().get(i).images().isEmpty();
            if (waits && (old == null || !request.undoing())) {
                // It waits for a photo (#735): only its values are kept. Photos it had stay, hidden with it.
                if (old == null) {
                    added++;
                    if (!dryRun) {
                        samples.hideProduct(productId, SampleHidden.WAITING);
                    }
                } else if (otherValues) {
                    edited++;
                }
                continue;
            }
            boolean back = !waits && old != null && old.hiddenBy() == SampleHidden.WAITING;
            if (back && !dryRun) {
                samples.hideProduct(productId, null);
            }
            Photos result = photos(productId, raw.products().get(i).images(),
                    photos.getOrDefault(productId, List.of()), dryRun);
            missing.addAll(result.missing());
            uploads += result.missing().size();
            SampleImportRequest.Video video = raw.products().get(i).video();
            VideoRow oldVideo = videos.get(productId);
            boolean sameVideo = video != null && oldVideo != null && oldVideo.sha256().equals(video.sha256())
                    && oldVideo.aiGenerated() == video.aiGenerated();
            boolean otherVideo = !sameVideo && (video != null || oldVideo != null);
            if (otherVideo && oldVideo != null && !dryRun) {
                samples.deleteVideo(oldVideo.id());
                files.deleteVideosAfterCommit(List.of(oldVideo));
            }
            if (otherVideo && video != null) {
                videoUploads++;
                missingVideos.add(new MissingVideo(productId, video.sha256(), video.aiGenerated()));
            }
            if (old == null) {
                added++;
            } else if (otherValues || result.changed() || otherVideo || back) {
                edited++;
            }
        }
        int hidden = hideWaiting(raw, before, dryRun);
        State state = found.isEmpty() ? State.NEW : changed || added + edited + hidden > 0 ? State.CHANGED : State.SAME;
        if (!dryRun && state != State.SAME) {
            audit.record("SAMPLE_STORE_IMPORTED", AuditTargetType.SAMPLE_STORE, id, data.name(), null,
                    "{\"productsNew\":" + added + ",\"productsChanged\":" + edited
                            + ",\"productsHidden\":" + hidden + "}");
        }
        return new SampleImportResult.Store(data.slug(), data.name(), state, products.size(), added, edited, hidden,
                uploads, videoUploads, gaps, List.of(), dryRun ? List.of() : missing, dryRun ? List.of() : missingVideos);
    }

    /** Products of the page whose row says that they wait for a photo. */
    private int hideWaiting(SampleImportRequest.Store raw, Map<String, ProductRow> before, boolean dryRun) {
        Set<String> waiting = new HashSet<>(raw.waitingRefs());
        raw.products().stream().filter(p -> !p.images().isEmpty()).forEach(p -> waiting.remove(p.ref().strip()));
        int hidden = 0;
        for (String ref : waiting) {
            ProductRow product = before.get(ref);
            if (product != null && product.hiddenBy() == null) {
                hidden++;
                if (!dryRun) {
                    samples.hideProduct(product.id(), SampleHidden.WAITING);
                }
            }
        }
        return hidden;
    }

    private record Photos(List<MissingImage> missing, boolean changed) {
    }

    /** The product's photos become those of the package, in its order; what the server lacks is answered. */
    private Photos photos(long productId, List<SampleImportRequest.Image> wanted, List<ImageRow> before,
            boolean dryRun) {
        Map<String, ImageRow> have = new HashMap<>();
        for (ImageRow image : before) {
            have.put(image.sha256(), image);
        }
        List<MissingImage> missing = new ArrayList<>();
        boolean changed = false;
        for (int position = 0; position < wanted.size(); position++) {
            SampleImportRequest.Image image = wanted.get(position);
            ImageRow old = have.get(image.sha256());
            if (old != null && old.aiGenerated() == image.aiGenerated()) {
                have.remove(image.sha256());
                if (old.position() != position) {
                    changed = true;
                    if (!dryRun) {
                        samples.moveImage(old.id(), position);
                    }
                }
            } else {
                changed = true;
                missing.add(new MissingImage(productId, image.sha256(), position, image.aiGenerated()));
            }
        }
        for (ImageRow gone : have.values()) {
            changed = true;
            if (!dryRun) {
                samples.deleteImage(gone.id());
                files.deleteAfterCommit(List.of(gone));
            }
        }
        return new Photos(missing, changed);
    }

    private static Gaps gaps(List<ProductData> products) {
        return new Gaps(count(products, p -> p.metal() == null && p.material() == null),
                count(products, p -> p.material() == null && p.fineness() == null),
                count(products, p -> p.weightGrams() == null), count(products, p -> p.price() == null));
    }

    private static int count(List<ProductData> products, Predicate<ProductData> missing) {
        return (int) products.stream().filter(missing).count();
    }

    private Known known() {
        Map<String, Long> categories = new HashMap<>();
        jdbc.query("SELECT slug, id FROM categories",
                (RowCallbackHandler) rs -> categories.put(rs.getString("slug"), rs.getLong("id")));
        Map<Metal, Set<Integer>> finenesses = new HashMap<>();
        jdbc.query("SELECT metal, value FROM finenesses",
                (RowCallbackHandler) rs -> finenesses.computeIfAbsent(Metal.valueOf(rs.getString("metal")),
                        metal -> new HashSet<>()).add(rs.getInt("value")));
        return new Known(categories, finenesses);
    }
}
