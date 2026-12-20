package az.jeparla.interest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** Most wanted products and site totals (#402): public, listed products only, hidden while there are few stores. */
@AuthIntegrationTest
class PublicInterestApiTests extends MerchantApiTestBase {

    @Autowired
    private InterestQueries queries;

    private long product() {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), "150.00").getId();
        });
    }

    @Test
    void aSavedProductIsWantedUntilItIsHidden() throws Exception {
        long product = product();
        buyers(product, 12);
        mvc.perform(get("/api/v1/products/most-wanted")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem((int) product)));
        jdbc.update("UPDATE products SET status = 'INACTIVE' WHERE id = ?", product);
        mvc.perform(get("/api/v1/products/most-wanted")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", everyItem(not((int) product))));
    }

    /** Places of these products among all wanted ones; -1 when a product is not wanted. */
    private List<Integer> places(long... products) {
        LocalDate today = LocalDate.now(InterestService.BAKU);
        List<Long> ids = queries.mostWanted(today.atStartOfDay(InterestService.BAKU).toInstant(), today,
                PublicInterestService.MIN_BUYERS, 10_000);
        return Arrays.stream(products).mapToObj(ids::indexOf).toList();
    }

    /** Buyers with a confirmed email who saved the product. */
    private void buyers(long product, int count) {
        savedBy(product, count, true);
    }

    private void savedBy(long product, int count, boolean emailVerified) {
        for (int i = 0; i < count; i++) {
            long buyer = newBuyer();
            jdbc.update("UPDATE users SET email_verified = ? WHERE id = ?", emailVerified, buyer);
            jdbc.update("INSERT INTO favorites (user_id, product_id) VALUES (?, ?)", buyer, product);
        }
    }

    private void clicks(long product, int count) {
        jdbc.update("INSERT INTO product_contact_clicks (product_id, day, clicks) VALUES (?, ?, ?)", product,
                LocalDate.now(InterestService.BAKU), count);
    }

    @Test
    void clicksNeverOutrankBuyers() {
        long clicked = product();
        long onlyClicked = product();
        long saved = product();
        long savedAndAsked = product();
        buyers(clicked, 3);
        clicks(clicked, 60);
        clicks(onlyClicked, 60);
        buyers(saved, 10);
        buyers(savedAndAsked, 10);
        clicks(savedAndAsked, 1);
        List<Integer> places = places(savedAndAsked, saved, clicked, onlyClicked);
        assertThat(places.subList(0, 3)).isSorted().doesNotContain(-1);
        assertThat(places.get(3)).isEqualTo(-1);
    }

    /** One person can open many accounts with made-up addresses, so those are not buyers (#468). */
    @Test
    void accountsWithoutAConfirmedEmailDoNotCount() {
        long product = product();
        savedBy(product, 10, false);
        buyers(product, 2);
        assertThat(places(product)).containsExactly(-1);
        buyers(product, 1);
        assertThat(places(product).get(0)).isNotNegative();
    }

    @Test
    void theSellerAndRepeatedActionsOfOneBuyerDoNotCount() {
        long product = product();
        buyers(product, 2);
        assertThat(places(product)).containsExactly(-1);
        long owner = jdbc.queryForObject("SELECT s.owner_id FROM stores s JOIN products p ON p.store_id = s.id"
                + " WHERE p.id = ?", Long.class, product);
        long buyer = jdbc.queryForObject("SELECT min(user_id) FROM favorites WHERE product_id = ?", Long.class,
                product);
        for (long user : new long[] {owner, buyer}) {
            jdbc.update("INSERT INTO cart_items (user_id, product_id) VALUES (?, ?)", user, product);
        }
        assertThat(places(product)).containsExactly(-1);
        buyers(product, 1);
        assertThat(places(product).get(0)).isNotNegative();
    }

    @Test
    void totalsArePublicAndHiddenBelowTenStores() throws Exception {
        // Every account of the test data has a reserved address, so no store counts.
        mvc.perform(get("/api/v1/site-stats")).andExpect(status().isOk())
                .andExpect(jsonPath("$.stores").isEmpty()).andExpect(jsonPath("$.customers").isEmpty());
    }
}
