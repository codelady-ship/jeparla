package az.jeparla.sample;

import static org.assertj.core.api.Assertions.assertThat;

import az.jeparla.product.Metal;
import az.jeparla.sample.SampleReader.Known;
import az.jeparla.sample.SampleRows.ProductData;
import az.jeparla.sample.SampleRows.StoreData;
import az.jeparla.sample.dto.SampleImportRequest.Image;
import az.jeparla.sample.dto.SampleImportRequest.Product;
import az.jeparla.sample.dto.SampleImportRequest.Store;
import az.jeparla.sample.dto.SampleImportResult.Problem;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Cells of a sample package: unknown stays unknown, unreadable is an error, nothing is guessed. */
class SampleReaderTests {

    private static final Known KNOWN = new Known(Map.of("uzukler", 7L), Map.of(Metal.GOLD, Set.of(585, 750)));
    private static final Image PHOTO = new Image("a".repeat(64), false);

    private static Store store(String slug, String whatsapp, Product... products) {
        return new Store(slug, "Test Zərgər", "@test.zerger", whatsapp, "", null, "PRECIOUS", "", "", "",
                List.of(products), null, null);
    }

    private static Product product(String ref, String metal, String fineness, String weight, String price,
            String url, String date) {
        return new Product(ref, "Üzük", "", "", "", "", "", "uzukler", metal, "", fineness, weight, "", price, url, date,
                List.of(PHOTO), null);
    }

    @Test
    void emptyCellsStayUnknown() {
        SampleReader reader = new SampleReader(KNOWN);
        Store store = store("test-zerger", "", product("01", "", "", "", "", "", ""));
        StoreData data = reader.store(store);
        ProductData product = reader.products(store).getFirst();

        assertThat(reader.problems()).isEmpty();
        assertThat(data.whatsapp()).isNull();
        assertThat(data.city()).isNull();
        assertThat(data.address()).isNull();
        assertThat(data.instagram()).isEqualTo("test.zerger");
        assertThat(product.metal()).isNull();
        assertThat(product.fineness()).isNull();
        assertThat(product.weightGrams()).isNull();
        assertThat(product.price()).isNull();
    }

    @Test
    void valuesAreReadWithTheScaleOfTheirColumn() {
        SampleReader reader = new SampleReader(KNOWN);
        ProductData product = reader.products(store("a", "", product("01", "GOLD", "585", "3,46", "185",
                "https://www.instagram.com/p/DhbJAh3oBqa/", "2026-12-26"))).getFirst();

        assertThat(reader.problems()).isEmpty();
        assertThat(product.weightGrams()).hasToString("3.460");
        assertThat(product.price()).hasToString("185.00");
        assertThat(product.fineness()).isEqualTo(585);
    }

    @Test
    void whatCannotBeReadIsAnErrorOfItsProduct() {
        SampleReader reader = new SampleReader(KNOWN);
        Store store = store("Test Zərgər", "123", product("01", "GOLD", "925", "abc", "0", "", ""),
                product("01", "BRONZE", "", "", "10", "https://example.com/p/abcdef/", "26.12.2026"));
        reader.store(store);
        reader.products(store);

        assertThat(reader.problems()).containsExactlyInAnyOrder(new Problem(null, "slug", "invalid"),
                new Problem(null, "whatsapp", "invalid"), new Problem("01", "fineness", "unknown"),
                new Problem("01", "weight_g", "invalid"), new Problem("01", "price_azn", "invalid"),
                new Problem("01", "metal", "unknown"), new Problem("01", "post_url", "invalid"),
                new Problem("01", "post_date", "invalid"), new Problem("01", "post_date", "required"),
                new Problem("01", "no", "duplicate"));
    }

    @Test
    void aPriceNeedsItsSourceAndDate() {
        SampleReader reader = new SampleReader(KNOWN);
        reader.products(store("a", "", product("01", "", "", "", "185", "", "")));
        assertThat(reader.problems()).containsExactly(new Problem("01", "post_url", "required"));
    }
}
