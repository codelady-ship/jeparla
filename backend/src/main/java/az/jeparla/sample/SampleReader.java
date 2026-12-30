package az.jeparla.sample;

import az.jeparla.auth.PhoneNumbers;
import az.jeparla.product.FashionMaterial;
import az.jeparla.product.Metal;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.dto.SampleImportRequest;
import az.jeparla.sample.dto.SampleImportResult.Problem;
import az.jeparla.store.InstagramHandle;
import az.jeparla.store.SellerKind;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Reads the text cells of one store of a package. An empty cell is an unknown value and stays unknown; a cell that
 * cannot be read is an error of its store and never a guess.
 */
final class SampleReader {

    private static final String TIME = "([01]\\d|2[0-3]):[0-5]\\d-([01]\\d|2[0-3]):[0-5]\\d";
    private static final String DAY = "(Mo|Tu|We|Th|Fr|Sa|Su)";
    /** "Mo-Fr 10:00-19:00; Sa 11:00-17:00", or one time without days. */
    private static final Pattern HOURS = Pattern.compile(TIME + "|" + DAY + "(-" + DAY + ")? " + TIME
            + "(; ?" + DAY + "(-" + DAY + ")? " + TIME + "){0,6}");
    static final Pattern SLUG = Pattern.compile("[a-z0-9]+(-[a-z0-9]+)*");
    private static final Pattern REF = Pattern.compile("[A-Za-z0-9-]{1,20}");
    private static final Pattern SHA256 = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern POST = Pattern.compile("https://www\\.instagram\\.com/(p|reel)/[A-Za-z0-9_-]{5,40}/?");
    private static final Pattern NUMBER = Pattern.compile("\\d{1,9}([.,]\\d{1,3})?");

    /** The metals and their finenesses, and the categories, of the ordinary catalog. */
    record Known(Map<String, Long> categories, Map<Metal, Set<Integer>> finenesses) {
    }

    private final Known known;
    private final List<Problem> problems = new ArrayList<>();
    private final boolean ownFiles;
    private String ref;

    SampleReader(Known known) {
        this(known, false);
    }

    SampleReader(Known known, boolean ownFiles) {
        this.known = known;
        this.ownFiles = ownFiles;
    }

    List<Problem> problems() {
        return problems;
    }

    StoreData store(SampleImportRequest.Store s) {
        ref = null;
        String slug = text("slug", s.slug(), 100, true);
        if (slug != null && !SLUG.matcher(slug).matches()) {
            wrong("slug", "invalid");
        }
        String name = text("name", s.name(), 80, true);
        String instagram = text("instagram", s.instagram(), 200, !ownFiles);
        if (instagram != null) {
            instagram = InstagramHandle.parse(instagram).orElseGet(() -> wrong("instagram", "invalid"));
        }
        String whatsapp = text("whatsapp", s.whatsapp(), 32, false);
        if (whatsapp != null) {
            whatsapp = PhoneNumbers.normalize(whatsapp);
            if (whatsapp == null) {
                wrong("whatsapp", "invalid");
            }
        }
        SellerKind kind = constant(SellerKind.class, "kind", text("kind", s.kind(), 16, true));
        return new StoreData(slug, name, instagram, whatsapp, text("city", s.city(), 60, false),
                text("address", s.address(), 200, false), kind,
                text("description_az", s.descriptionAz(), 1000, false),
                text("description_en", s.descriptionEn(), 1000, false),
                text("description_ru", s.descriptionRu(), 1000, false), hours(s.openingHours()));
    }

    /** Only a form that the site can read; anything else is refused, not shown as written. */
    private String hours(String cell) {
        String hours = text("opening_hours", cell, 200, false);
        if (hours != null && !HOURS.matcher(hours).matches()) {
            wrong("opening_hours", "invalid");
        }
        return hours;
    }

    List<ProductData> products(SampleImportRequest.Store s) {
        Set<String> refs = new HashSet<>();
        Set<String> waiting = s.waitingRefs();
        List<ProductData> read = new ArrayList<>();
        for (SampleImportRequest.Product p : s.products()) {
            ProductData product = product(p);
            if (product.ref() != null && !refs.add(product.ref())) {
                wrong("no", "duplicate");
            }
            Set<String> photos = new HashSet<>();
            for (SampleImportRequest.Image image : p.images()) {
                if (!SHA256.matcher(image.sha256()).matches()) {
                    wrong("images", "invalid");
                } else if (!photos.add(image.sha256())) {
                    wrong("images", "duplicate");
                }
            }
            if (p.images().isEmpty() && !waiting.contains(ref)) {
                wrong("images", "required");
            }
            if (p.video() != null && !SHA256.matcher(p.video().sha256()).matches()) {
                wrong("video", "invalid");
            }
            read.add(product);
        }
        ref = null;
        return read;
    }

    private ProductData product(SampleImportRequest.Product p) {
        ref = p.ref() == null ? "" : p.ref().strip();
        String number = text("no", p.ref(), 20, true);
        if (number != null && !REF.matcher(number).matches()) {
            wrong("no", "invalid");
        }
        String category = text("category_slug", p.category(), 100, !ownFiles);
        Long categoryId = category == null ? null : known.categories().get(category);
        if (category != null && categoryId == null) {
            wrong("category_slug", "unknown");
        }
        Metal metal = constant(Metal.class, "metal", text("metal", p.metal(), 16, false));
        FashionMaterial material = constant(FashionMaterial.class, "material", text("material", p.material(), 32, false));
        if (metal != null && material != null) {
            wrong("material", "invalid");
        }
        Integer fineness = null;
        BigDecimal hallmark = number("fineness", p.fineness(), 0);
        if (hallmark != null) {
            fineness = hallmark.intValue();
            if (metal == null || !known.finenesses().getOrDefault(metal, Set.of()).contains(fineness)) {
                wrong("fineness", "unknown");
            }
        }
        String post = text("post_url", p.postUrl(), 200, false);
        if (post != null && !POST.matcher(post).matches()) {
            wrong("post_url", "invalid");
        }
        LocalDate date = null;
        String day = text("post_date", p.postDate(), 10, false);
        if (day != null) {
            try {
                date = LocalDate.parse(day);
            } catch (DateTimeParseException e) {
                wrong("post_date", "invalid");
            }
        }
        BigDecimal price = number("price_azn", p.price(), 2);
        if (price != null && !ownFiles && (post == null || date == null)) {
            // A price of the store's Instagram is shown with where and when it was seen.
            wrong(post == null ? "post_url" : "post_date", "required");
        }
        return new ProductData(number, text("name_az", p.nameAz(), 160, true), text("name_en", p.nameEn(), 160, false),
                text("name_ru", p.nameRu(), 160, false), text("description_az", p.descriptionAz(), 1000, false),
                text("description_en", p.descriptionEn(), 1000, false),
                text("description_ru", p.descriptionRu(), 1000, false), categoryId, metal, material, fineness,
                number("weight_g", p.weightGrams(), 3), text("size", p.size(), 20, false), price, post, date);
    }

    /** A positive decimal with at most {@code scale} digits after the point, or null. */
    private BigDecimal number(String field, String raw, int scale) {
        String value = text(field, raw, 20, false);
        if (value == null) {
            return null;
        }
        if (NUMBER.matcher(value).matches()) {
            BigDecimal number = new BigDecimal(value.replace(',', '.'));
            // 5 digits are more than any piece weighs (NUMERIC(8, 3)).
            boolean fits = !field.equals("weight_g") || number.compareTo(BigDecimal.valueOf(10_000)) < 0;
            if (number.signum() > 0 && fits && number.stripTrailingZeros().scale() <= scale) {
                return number.setScale(scale, RoundingMode.UNNECESSARY);
            }
        }
        return wrong(field, "invalid");
    }

    private <E extends Enum<E>> E constant(Class<E> type, String field, String value) {
        if (value == null) {
            return null;
        }
        try {
            return Enum.valueOf(type, value);
        } catch (IllegalArgumentException e) {
            return wrong(field, "unknown");
        }
    }

    private String text(String field, String raw, int max, boolean required) {
        // PostgreSQL text has no NUL.
        String value = raw == null ? "" : raw.replace("\0", "").strip();
        if (value.isEmpty()) {
            return required ? wrong(field, "required") : null;
        }
        return value.length() > max ? wrong(field, "tooLong") : value;
    }

    private <T> T wrong(String field, String code) {
        problems.add(new Problem(ref, field, code));
        return null;
    }
}
