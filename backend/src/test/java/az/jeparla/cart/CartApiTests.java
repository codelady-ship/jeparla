package az.jeparla.cart;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Category;
import az.jeparla.product.Fineness;
import az.jeparla.product.Metal;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;

/**
 * The buyer's cart (#359): own cart only, idempotent add and remove, listed products only, the price when added
 * next to today's, the limit, and the guest cart merged after sign-in.
 */
@AuthIntegrationTest
class CartApiTests extends MerchantApiTestBase {

    private static final String CART = "/api/v1/cart";

    private long listedProduct(String price) {
        return tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            return data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), price).getId();
        });
    }

    @Test
    void guestsHaveNoServerCart() throws Exception {
        mvc.perform(get(CART)).andExpect(status().isUnauthorized());
        mvc.perform(put(CART + "/1")).andExpect(status().isUnauthorized());
        mvc.perform(delete(CART + "/1")).andExpect(status().isUnauthorized());
        mvc.perform(json(post(CART + "/import"), "{\"productIds\": []}")).andExpect(status().isUnauthorized());
    }

    @Test
    void addingAndRemovingIsIdempotentAndPrivate() throws Exception {
        long buyer = newBuyer();
        long other = newBuyer();
        long product = listedProduct("640.00");

        mvc.perform(put(CART + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        mvc.perform(put(CART + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM cart_items WHERE user_id = ?", Long.class, buyer))
                .isOne();
        // The cart is apart from the saved products.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM favorites WHERE user_id = ?", Long.class, buyer))
                .isZero();

        mvc.perform(get(CART).with(buyer(buyer)))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].product.id").value(product))
                .andExpect(jsonPath("$[0].product.priceFrom.amount").value("640.00"))
                .andExpect(jsonPath("$[0].savedPrice.amount").value("640.00"))
                .andExpect(jsonPath("$[0].savedPrice.currency").value("AZN"))
                .andExpect(jsonPath("$[0].addedAt").isNotEmpty());
        mvc.perform(get(CART).with(buyer(other))).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(delete(CART + "/" + product).with(buyer(other))).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM cart_items WHERE user_id = ?", Long.class, buyer))
                .isOne();

        jdbc.update("UPDATE product_variants SET price = 600.00 WHERE product_id = ?", product);
        mvc.perform(get(CART).with(buyer(buyer)))
                .andExpect(jsonPath("$[0].product.priceFrom.amount").value("600.00"))
                .andExpect(jsonPath("$[0].savedPrice.amount").value("640.00"));

        mvc.perform(delete(CART + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        mvc.perform(delete(CART + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        mvc.perform(get(CART).with(buyer(buyer))).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void onlyListedProductsAreAddedAndHiddenOnesAreLeftOut() throws Exception {
        long buyer = newBuyer();
        mvc.perform(put(CART + "/999999999").with(buyer(buyer))).andExpect(status().isNotFound());
        long draft = tx.execute(status -> data.product(data.approvedStore(data.merchant()), data.category(),
                data.fineness(Metal.GOLD), "10.00").getId());
        mvc.perform(put(CART + "/" + draft).with(buyer(buyer))).andExpect(status().isNotFound());

        long product = listedProduct("90.00");
        mvc.perform(put(CART + "/" + product).with(buyer(buyer))).andExpect(status().isNoContent());
        jdbc.update("UPDATE products SET status = 'INACTIVE', deleted_at = now() WHERE id = ?", product);
        mvc.perform(get(CART).with(buyer(buyer))).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void theCartHoldsAtMostOneHundredProducts() throws Exception {
        long buyer = newBuyer();
        List<Long> products = tx.execute(status -> {
            Store store = data.approvedStore(data.merchant());
            Category category = data.category();
            Fineness fineness = data.fineness(Metal.GOLD);
            List<Long> ids = new ArrayList<>();
            for (int i = 0; i <= CartService.MAX_ITEMS; i++) {
                ids.add(data.publicProduct(store, category, fineness, "10.00").getId());
            }
            return ids;
        });
        for (long id : products.subList(0, CartService.MAX_ITEMS)) {
            jdbc.update("INSERT INTO cart_items (user_id, product_id, saved_price, saved_currency) "
                    + "VALUES (?, ?, ?, 'AZN')", buyer, id, new BigDecimal("10.00"));
        }
        mvc.perform(put(CART + "/" + products.getLast()).with(buyer(buyer)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("cart.limit"));
        // A product already in the cart is still fine (idempotent).
        mvc.perform(put(CART + "/" + products.getFirst()).with(buyer(buyer))).andExpect(status().isNoContent());
        // The import skips what does not fit.
        mvc.perform(json(post(CART + "/import"), "{\"productIds\": [%d]}".formatted(products.getLast()))
                .with(buyer(buyer))).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM cart_items WHERE user_id = ?", Long.class, buyer))
                .isEqualTo(CartService.MAX_ITEMS);
    }

    @Test
    void theGuestCartIsMergedAfterSignIn() throws Exception {
        long buyer = newBuyer();
        long first = listedProduct("100.00");
        long second = listedProduct("200.00");
        long guestOnly = listedProduct("400.00");
        mvc.perform(put(CART + "/" + first).with(buyer(buyer))).andExpect(status().isNoContent());
        String body = """
                {"productIds": [%d, %d, %d, %d, 999999999],
                 "prices": [
                   {"productId": %d, "amount": "350.50", "currency": "AZN", "savedAt": "2026-10-01T08:00:00Z"},
                   {"productId": %d, "amount": "1.00", "currency": "AZN", "savedAt": "2026-10-01T08:00:00Z"}
                 ]}
                """.formatted(first, second, second, guestOnly, guestOnly, first);
        mvc.perform(json(post(CART + "/import"), body).with(buyer(buyer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3));
        mvc.perform(json(post(CART + "/import"), body).with(buyer(buyer)))
                .andExpect(jsonPath("$.length()").value(3));
        assertThat(jdbc.queryForObject("SELECT saved_price FROM cart_items WHERE user_id = ? AND product_id = ?",
                BigDecimal.class, buyer, guestOnly)).isEqualByComparingTo("350.50");
        assertThat(jdbc.queryForObject("SELECT saved_price FROM cart_items WHERE user_id = ? AND product_id = ?",
                BigDecimal.class, buyer, first)).isEqualByComparingTo("100.00");
        mvc.perform(json(post(CART + "/import"), "{\"productIds\": [0]}").with(buyer(buyer)))
                .andExpect(status().isBadRequest());
    }
}
