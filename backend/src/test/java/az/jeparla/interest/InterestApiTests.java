package az.jeparla.interest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.auth.User;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.product.Product;
import az.jeparla.store.Store;
import az.jeparla.support.AuthIntegrationTest;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/**
 * The interest panel (#359): a seller sees only the own store, the admin every store; counts of the window only, no
 * buyer named; days and paging validated.
 */
@AuthIntegrationTest
class InterestApiTests extends MerchantApiTestBase {

    private static final String MINE = "/api/v1/merchant/store/interest";
    private static final String ALL = "/api/v1/admin/interest";

    private record Shop(long owner, long store, long product, String slug) {
    }

    private static JwtRequestPostProcessor admin() {
        return jwt().jwt(token -> token.subject("1")).authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private Shop shop() {
        return tx.execute(status -> {
            User owner = data.merchant();
            Store store = data.approvedStore(owner);
            Product product = data.publicProduct(store, data.category(), data.fineness(Metal.GOLD), "100.00");
            return new Shop(owner.getId(), store.getId(), product.getId(), product.getSlug());
        });
    }

    private void favorite(long user, long product, String ago) {
        jdbc.update("INSERT INTO favorites (user_id, product_id, created_at) VALUES (?, ?, now() - ?::interval)", user,
                product, ago);
    }

    private void cart(long user, long product) {
        jdbc.update("INSERT INTO cart_items (user_id, product_id) VALUES (?, ?)", user, product);
    }

    private void alert(long user, long product) {
        jdbc.update("INSERT INTO price_alerts (user_id, product_id, target_amount, target_currency) "
                + "VALUES (?, ?, 90.00, 'AZN')", user, product);
    }

    private void clicks(long product, long clicks) {
        jdbc.update("INSERT INTO product_contact_clicks (product_id, day, clicks) VALUES (?, ?, ?)", product,
                LocalDate.now(ZoneId.of("Asia/Baku")), clicks);
    }

    @Test
    void aSellerSeesOnlyTheOwnStoreAndNoBuyer() throws Exception {
        Shop mine = shop();
        Shop other = shop();
        long first = newBuyer();
        long second = newBuyer();
        favorite(first, mine.product(), "1 hour");
        favorite(second, mine.product(), "2 days");
        // Outside a 30-day window.
        long third = newBuyer();
        favorite(third, mine.product(), "40 days");
        cart(first, mine.product());
        alert(second, mine.product());
        clicks(mine.product(), 4);
        favorite(first, other.product(), "1 hour");
        clicks(other.product(), 9);

        String body = mvc.perform(get(MINE).with(merchant(mine.owner())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days").value(30))
                .andExpect(jsonPath("$.totals.favorites").value(2))
                .andExpect(jsonPath("$.totals.cartAdds").value(1))
                .andExpect(jsonPath("$.totals.contactClicks").value(4))
                .andExpect(jsonPath("$.totals.priceAlerts").value(1))
                .andExpect(jsonPath("$.products.length()").value(1))
                .andExpect(jsonPath("$.products[0].productId").value(mine.product()))
                .andExpect(jsonPath("$.products[0].slug").value(mine.slug()))
                .andExpect(jsonPath("$.products[0].name.az").isNotEmpty())
                .andExpect(jsonPath("$.products[0].favorites").value(2))
                .andExpect(jsonPath("$.products[0].cartAdds").value(1))
                .andExpect(jsonPath("$.products[0].contactClicks").value(4))
                .andExpect(jsonPath("$.products[0].priceAlerts").value(1))
                .andExpect(jsonPath("$.products[0].lastActivityAt").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("@jeparla.test").doesNotContain("userId");

        mvc.perform(get(MINE).param("days", "60").with(merchant(mine.owner())))
                .andExpect(jsonPath("$.totals.favorites").value(3));
        // The other seller sees only the other store.
        mvc.perform(get(MINE).with(merchant(other.owner())))
                .andExpect(jsonPath("$.products.length()").value(1))
                .andExpect(jsonPath("$.products[0].productId").value(other.product()))
                .andExpect(jsonPath("$.totals.contactClicks").value(9));
    }

    @Test
    void onlySellersWithAStoreAndValidDays() throws Exception {
        Shop mine = shop();
        mvc.perform(get(MINE).with(merchant(mine.owner()))).andExpect(jsonPath("$.products.length()").value(0))
                .andExpect(jsonPath("$.totals.favorites").value(0));
        mvc.perform(get(MINE).param("days", "0").with(merchant(mine.owner())))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("interest.days"));
        mvc.perform(get(MINE).param("days", "366").with(merchant(mine.owner())))
                .andExpect(status().isBadRequest());
        mvc.perform(get(MINE).param("days", "abc").with(merchant(mine.owner()))).andExpect(status().isBadRequest());
        mvc.perform(get(MINE).with(merchant(newMerchant()))).andExpect(status().isNotFound());
        mvc.perform(get(MINE).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(get(MINE)).andExpect(status().isUnauthorized());
    }

    @Test
    void theAdminSeesEveryStoreAndFiltersByStore() throws Exception {
        Shop a = shop();
        Shop b = shop();
        long buyer = newBuyer();
        favorite(buyer, a.product(), "1 hour");
        cart(buyer, b.product());
        alert(buyer, b.product());

        mvc.perform(get(ALL).param("storeId", String.valueOf(b.store())).with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].store.id").value(b.store()))
                .andExpect(jsonPath("$.content[0].store.slug").isNotEmpty())
                .andExpect(jsonPath("$.content[0].store.name").isNotEmpty())
                .andExpect(jsonPath("$.content[0].productId").value(b.product()))
                .andExpect(jsonPath("$.content[0].cartAdds").value(1))
                .andExpect(jsonPath("$.content[0].priceAlerts").value(1))
                .andExpect(jsonPath("$.content[0].favorites").value(0));
        mvc.perform(get(ALL).param("storeId", String.valueOf(a.store())).param("page", "5").with(admin()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(0))
                .andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(get(ALL).with(admin())).andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(0)).andExpect(jsonPath("$.size").value(20));

        mvc.perform(get(ALL).param("page", "-1").with(admin())).andExpect(status().isBadRequest());
        mvc.perform(get(ALL).param("size", "0").with(admin())).andExpect(status().isBadRequest());
        mvc.perform(get(ALL).param("size", "101").with(admin())).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("admin.page"));
        mvc.perform(get(ALL).param("size", "x").with(admin())).andExpect(status().isBadRequest());
        mvc.perform(get(ALL).param("days", "400").with(admin())).andExpect(status().isBadRequest());
        mvc.perform(get(ALL).with(merchant(a.owner()))).andExpect(status().isForbidden());
    }
}
