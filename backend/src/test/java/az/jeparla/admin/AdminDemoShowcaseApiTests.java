package az.jeparla.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.AuthTestClient;
import org.junit.jupiter.api.Test;

/**
 * Demo showcase (#320): an admin loads three invented stores marked demo, the public API shows them with the demo
 * flag and without any contact number, contact clicks are not counted, and one removal deletes all of it.
 */
@AuthIntegrationTest
class AdminDemoShowcaseApiTests extends MerchantApiTestBase {

    private static final String SHOWCASE = "/api/v1/admin/demo-showcase";

    @Test
    void anAdminLoadsAndRemovesTheDemoShowcase() throws Exception {
        var admin = AdminTestTokens.admin(newMerchant());
        mvc.perform(get(SHOWCASE).with(merchant(newMerchant()))).andExpect(status().isForbidden());
        mvc.perform(post(SHOWCASE).with(merchant(newMerchant()))).andExpect(status().isForbidden());
        try {
            mvc.perform(post(SHOWCASE).with(admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.stores").value(3))
                    .andExpect(jsonPath("$.products").value(18));
            mvc.perform(post(SHOWCASE).with(admin))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("admin.demo_showcase_loaded"));

            // Public: marked demo, no WhatsApp or phone, not verified.
            mvc.perform(get("/api/v1/stores/numune-qizil-demo"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.demo").value(true))
                    .andExpect(jsonPath("$.whatsapp").value(""))
                    .andExpect(jsonPath("$.phone").value(""))
                    .andExpect(jsonPath("$.verification.seller").value("NONE"));
            mvc.perform(get("/api/v1/products/numune-demo-1-1"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.store.demo").value(true))
                    .andExpect(jsonPath("$.images[0].url").value("/demo/ring-gold-1.jpg"));

            // A click on a demo product is not counted.
            long productId = jdbc.queryForObject("SELECT id FROM products WHERE slug = 'numune-demo-1-1'", Long.class);
            mvc.perform(post("/api/v1/products/" + productId + "/contact-click")
                    .with(AuthTestClient.from(AuthTestClient.nextIp()))).andExpect(status().isNoContent());
            assertThat(jdbc.queryForObject("SELECT count(*) FROM product_contact_clicks WHERE product_id = ?",
                    Integer.class, productId)).isZero();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'DEMO_SHOWCASE_LOADED'",
                    Integer.class)).isPositive();
        } finally {
            mvc.perform(delete(SHOWCASE).with(admin))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.stores").value(0))
                    .andExpect(jsonPath("$.products").value(0));
        }
        mvc.perform(get("/api/v1/stores/numune-qizil-demo")).andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM users WHERE email LIKE 'demo-showcase-%@jeparla.invalid'", Integer.class))
                .isZero();
        // Removing again is a no-op.
        mvc.perform(delete(SHOWCASE).with(admin)).andExpect(status().isOk()).andExpect(jsonPath("$.stores").value(0));
    }

    @Test
    void realStoresAreNotDemo() throws Exception {
        long storeId = seller(az.jeparla.store.SellerKind.PRECIOUS, true).storeId();
        String slug = jdbc.queryForObject("SELECT slug FROM stores WHERE id = ?", String.class, storeId);
        mvc.perform(get("/api/v1/stores/" + slug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.demo").doesNotExist());
    }
}
