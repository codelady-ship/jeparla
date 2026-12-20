package az.jeparla.interest;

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
import org.junit.jupiter.api.Test;

/** Most wanted products and site totals (#402): public, listed products only, hidden while there are few stores. */
@AuthIntegrationTest
class PublicInterestApiTests extends MerchantApiTestBase {

    private long product() {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), "150.00").getId();
        });
    }

    @Test
    void aSavedProductIsWantedUntilItIsHidden() throws Exception {
        long product = product();
        for (int i = 0; i < 12; i++) {
            jdbc.update("INSERT INTO favorites (user_id, product_id) VALUES (?, ?)", newBuyer(), product);
        }
        mvc.perform(get("/api/v1/products/most-wanted")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem((int) product)));
        jdbc.update("UPDATE products SET status = 'INACTIVE' WHERE id = ?", product);
        mvc.perform(get("/api/v1/products/most-wanted")).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", everyItem(not((int) product))));
    }

    @Test
    void totalsArePublicAndHiddenBelowTenStores() throws Exception {
        // Every account of the test data has a reserved address, so no store counts.
        mvc.perform(get("/api/v1/site-stats")).andExpect(status().isOk())
                .andExpect(jsonPath("$.stores").isEmpty()).andExpect(jsonPath("$.customers").isEmpty());
    }
}
