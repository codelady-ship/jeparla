package az.jeparla.sample;

import az.jeparla.auth.PhoneNumbers;
import az.jeparla.common.error.ApiException;
import az.jeparla.merchant.CatalogPages;
import az.jeparla.merchant.PdfProcess;
import az.jeparla.merchant.Slugs;
import az.jeparla.merchant.XlsxTable;
import az.jeparla.merchant.dto.ImageUploadDto;
import az.jeparla.merchant.dto.ImageUploadRequest;
import az.jeparla.sample.SampleRows.ImageRow;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.ProductRow;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.SampleRows.VideoRow;
import az.jeparla.sample.SampleStores.Joined;
import az.jeparla.sample.dto.SampleImportRequest;
import az.jeparla.sample.dto.SampleMatchDto;
import az.jeparla.sample.dto.SampleMatchDto.State;
import az.jeparla.sample.dto.SampleMatchRequest;
import az.jeparla.sample.dto.SamplePdfDto;
import az.jeparla.store.InstagramHandle;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reads what an admin has of a store (#646): a catalog PDF or an Excel file, and whether the store is here already.
 * Nothing is saved: that is the import ({@link SampleImportService}).
 */
@Service
@PreAuthorize("hasRole('ADMIN')")
public class SampleIntakeService {

    private static final int MAX_ROWS = 200;

    private final SampleStores samples;
    private final SampleFiles files;

    public SampleIntakeService(SampleStores samples, SampleFiles files) {
        this.samples = samples;
        this.files = files;
    }

    public ImageUploadDto uploadPdf(ImageUploadRequest request) {
        return files.uploadPdf(request);
    }

    public SamplePdfDto readPdf(String key) {
        CatalogPages.Catalog catalog = PdfProcess.pages(files.takePdf(key));
        return new SamplePdfDto(catalog.title(), catalog.pages().stream()
                .map(page -> new SamplePdfDto.Page(page.number(), page.text(),
                        page.photos().stream().map(this::photo).toList()))
                .toList());
    }

    private SamplePdfDto.Photo photo(CatalogPages.Photo photo) {
        boolean large = photo.largeEnough();
        return new SamplePdfDto.Photo(large ? files.stagePdfPhoto(photo.jpeg()) : null, sha256(photo.jpeg()),
                photo.width(), photo.height(), photo.label(), photo.caption());
    }

    public List<List<String>> readTable(String xlsx) {
        try {
            return XlsxTable.cells(Base64.getDecoder().decode(xlsx), MAX_ROWS);
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "merchant.import_xlsx_unreadable", "xlsx");
        }
    }

    // ------------------------------------------------------------------ is it here already

    @Transactional(readOnly = true)
    public SampleMatchDto match(SampleMatchRequest request) {
        if (request.slug() != null && !request.slug().isBlank()) {
            StoreRow row = samples.bySlug(request.slug().strip()).orElseThrow(ApiException::notFound);
            return found(State.SAME, row, null);
        }
        String slug = Slugs.of(request.name() == null ? "" : request.name(), 100, "store");
        String instagram = InstagramHandle.parse(request.instagram()).orElse(null);
        String whatsapp = request.whatsapp() == null ? null : PhoneNumbers.normalize(request.whatsapp());

        List<Joined> joined = samples.joined(slug, instagram, whatsapp);
        if (!joined.isEmpty() && joined.getFirst().sameContact()) {
            return new SampleMatchDto(State.JOINED, slug, null, joined.getFirst().name(), null, null, null, List.of());
        }
        List<StoreRow> alike = samples.alike(slug, instagram, whatsapp);
        Optional<StoreRow> same = alike.stream().filter(row -> agrees(row.data(), slug, instagram, whatsapp))
                .findFirst();
        if (same.isPresent()) {
            return same.get().claimedAt() == null ? found(State.SAME, same.get(), null)
                    : new SampleMatchDto(State.JOINED, slug, null, same.get().data().name(), null, null, null, List.of());
        }
        String free = samples.slugTaken(slug) || joined.stream().anyMatch(j -> j.slug().equals(slug))
                ? Slugs.withSuffix(slug, 4) : slug;
        if (!alike.isEmpty()) {
            StoreRow row = alike.getFirst();
            return row.claimedAt() == null ? found(State.UNSURE, row, free)
                    : new SampleMatchDto(State.JOINED_NAME, slug, free, row.data().name(), null, null, null, List.of());
        }
        if (!joined.isEmpty()) {
            return new SampleMatchDto(State.JOINED_NAME, slug, free, joined.getFirst().name(), null, null, null,
                    List.of());
        }
        return new SampleMatchDto(State.NEW, slug, null, null, null, null, null, List.of());
    }

    /** Neither contact says otherwise, and with another name both have to be known to be the same. */
    private static boolean agrees(StoreData d, String slug, String instagram, String whatsapp) {
        boolean otherInstagram = instagram != null && d.instagram() != null
                && !instagram.equalsIgnoreCase(d.instagram());
        boolean otherNumber = whatsapp != null && d.whatsapp() != null && !whatsapp.equals(d.whatsapp());
        boolean sameInstagram = instagram != null && instagram.equalsIgnoreCase(d.instagram());
        return !otherInstagram && !otherNumber && (d.slug().equals(slug) || sameInstagram);
    }

    private SampleMatchDto found(State state, StoreRow row, String otherSlug) {
        StoreData d = row.data();
        Map<Long, List<ImageRow>> images = samples.images(row.id()).stream()
                .collect(Collectors.groupingBy(ImageRow::productId));
        Map<Long, VideoRow> videos = samples.videos(row.id()).stream()
                .collect(Collectors.toMap(VideoRow::productId, Function.identity()));
        List<ProductRow> products = samples.products(row.id());
        SampleImportRequest.Store page = new SampleImportRequest.Store(d.slug(), d.name(), handle(d.instagram()),
                d.whatsapp(), d.city(), d.address(), d.kind().name(), d.descriptionAz(), d.descriptionEn(),
                d.descriptionRu(), products.stream().map(p -> cells(p, images.getOrDefault(p.id(), List.of()),
                        videos.get(p.id()))).toList(),
                products.stream().filter(p -> p.hiddenBy() == SampleHidden.WAITING).map(p -> p.data().ref()).toList(),
                d.openingHours());
        return new SampleMatchDto(state, d.slug(), otherSlug, d.name(), row.id(), row.status(), page,
                products.stream().map(ProductRow::id).toList());
    }

    private static SampleImportRequest.Product cells(ProductRow row, List<ImageRow> images, VideoRow video) {
        ProductData d = row.data();
        return new SampleImportRequest.Product(d.ref(), d.nameAz(), d.nameEn(), d.nameRu(), d.descriptionAz(),
                d.descriptionEn(), d.descriptionRu(), row.categorySlug(), text(d.metal()), text(d.material()),
                text(d.fineness()), plain(d.weightGrams()), d.size(), plain(d.price()), d.postUrl(), text(d.postDate()),
                images.stream().sorted(Comparator.comparingInt(ImageRow::position))
                        .map(i -> new SampleImportRequest.Image(i.sha256(), i.aiGenerated())).toList(),
                video == null ? null : new SampleImportRequest.Video(video.sha256(), video.aiGenerated()));
    }

    private static String handle(String instagram) {
        return instagram == null ? null : "@" + instagram;
    }

    private static String text(Object value) {
        return value == null ? null : value.toString();
    }

    private static String plain(BigDecimal value) {
        return value == null ? null : value.stripTrailingZeros().toPlainString();
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
