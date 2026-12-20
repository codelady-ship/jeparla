package az.jeparla.merchant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import org.junit.jupiter.api.Test;

/** One seller account cannot fill the database with products created one by one (#460). */
@AuthIntegrationTest
class ProductCreateLimitApiTests extends MerchantApiTestBase {

    private static final String PRODUCTS = "/api/v1/merchant/products";

    @Test
    void createdProductsOfOneAccountAreLimited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        long fineness = fineness(Metal.GOLD);
        // A refused request counts too.
        String refused = goldProduct(999_999_999L, fineness, "150.00");
        for (int i = 0; i < RateLimitPolicy.PRODUCT_CREATE_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(json(post(PRODUCTS), refused).with(seller.token())).andExpect(status().is(400));
        }

        String valid = goldProduct(category(), fineness, "150.00");
        mvc.perform(json(post(PRODUCTS), valid).with(seller.token()))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(json(post(PRODUCTS), valid).with(other.token())).andExpect(status().isCreated());
    }
}
