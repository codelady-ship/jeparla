package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import org.junit.jupiter.api.Test;

/** Same design in another metal (V70): the seller links two own products; the product page shows the switch. */
@AuthIntegrationTest
class MetalSiblingApiTests extends MerchantApiTestBase {

    private long gold(Seller seller) throws Exception {
        return createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "450.00"));
    }

    private long silver(Seller seller) throws Exception {
        String json = goldProduct(category(), fineness(Metal.SILVER), "90.00").replace("\"GOLD\"", "\"SILVER\"")
                .replace("Qızıl üzük", "Gümüş üzük");
        return createProduct(seller, json);
    }

    private long platinum(Seller seller) throws Exception {
        String json = goldProduct(category(), fineness(Metal.PLATINUM), "900.00").replace("\"GOLD\"", "\"PLATINUM\"")
                .replace("Qızıl üzük", "Platin üzük");
        return createProduct(seller, json);
    }

    private Long siblingOf(long productId) {
        return jdbc.queryForObject("SELECT metal_sibling_id FROM products WHERE id = ?", Long.class, productId);
    }

    private static String link(long productId) {
        return "/api/v1/merchant/products/" + productId + "/metal-sibling";
    }

    private void publish(long productId) {
        jdbc.update("UPDATE products SET status = 'APPROVED', submitted_at = now(), published_at = now() WHERE id = ?",
                productId);
    }

    private String slug(long productId) {
        return jdbc.queryForObject("SELECT slug FROM products WHERE id = ?", String.class, productId);
    }

    @Test
    void linksBothWaysAndThePublicPageShowsTheOtherMetal() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long gold = gold(seller);
        long silver = silver(seller);

        mvc.perform(get(link(gold)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.siblingId").doesNotExist())
                .andExpect(jsonPath("$.options.length()").value(1))
                .andExpect(jsonPath("$.options[0].id").value(silver))
                .andExpect(jsonPath("$.options[0].metal").value("SILVER"));

        mvc.perform(json(put(link(gold)), "{\"siblingId\": " + silver + "}").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.siblingId").value(silver));
        assertThat(jdbc.queryForObject("SELECT metal_sibling_id FROM products WHERE id = ?", Long.class, silver))
                .isEqualTo(gold);
        // Linking changes nothing that is sold: no new review.
        assertThat(jdbc.queryForObject("SELECT status FROM products WHERE id = ?", String.class, gold))
                .isEqualTo("DRAFT");

        publish(gold);
        // The other product is not public yet: no switch.
        mvc.perform(get("/api/v1/products/" + slug(gold)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.metalSibling").doesNotExist());
        publish(silver);
        mvc.perform(get("/api/v1/products/" + slug(gold)))
                .andExpect(jsonPath("$.metalSibling.slug").value(slug(silver)))
                .andExpect(jsonPath("$.metalSibling.metal").value("SILVER"));
        mvc.perform(get("/api/v1/products/" + slug(silver)))
                .andExpect(jsonPath("$.metalSibling.slug").value(slug(gold)))
                .andExpect(jsonPath("$.metalSibling.metal").value("GOLD"));

        mvc.perform(json(put(link(silver)), "{\"siblingId\": null}").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.siblingId").doesNotExist());
        assertThat(jdbc.queryForObject("SELECT metal_sibling_id FROM products WHERE id = ?", Long.class, gold))
                .isNull();
        mvc.perform(get("/api/v1/products/" + slug(gold))).andExpect(jsonPath("$.metalSibling").doesNotExist());
    }

    @Test
    void anotherLinkMovesThePartner() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long gold = gold(seller);
        long silver = silver(seller);
        long otherGold = gold(seller);
        mvc.perform(json(put(link(gold)), "{\"siblingId\": " + silver + "}").with(seller.token()))
                .andExpect(status().isOk());

        mvc.perform(json(put(link(otherGold)), "{\"siblingId\": " + silver + "}").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.siblingId").value(silver));
        assertThat(jdbc.queryForObject("SELECT metal_sibling_id FROM products WHERE id = ?", Long.class, gold))
                .isNull();
        assertThat(jdbc.queryForObject("SELECT metal_sibling_id FROM products WHERE id = ?", Long.class, silver))
                .isEqualTo(otherGold);
    }

    @Test
    void refusesTheSameMetalItselfBijouterieAndAnotherStore() throws Exception {
        Seller seller = seller(SellerKind.MIXED, true);
        long gold = gold(seller);
        long otherGold = gold(seller);
        long beads = createProduct(seller, beadsProduct(category(), "Muncuq boyunbağı"));
        Seller stranger = seller(SellerKind.PRECIOUS, true);
        long strangerSilver = silver(stranger);

        for (long target : new long[] {otherGold, gold, beads, strangerSilver, 999_999_999L}) {
            mvc.perform(json(put(link(gold)), "{\"siblingId\": " + target + "}").with(seller.token()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("merchant.metal_sibling"));
        }
        // Another seller cannot read or change the link.
        mvc.perform(get(link(gold)).with(stranger.token())).andExpect(status().isForbidden());
        mvc.perform(json(put(link(gold)), "{\"siblingId\": null}").with(stranger.token()))
                .andExpect(status().isForbidden());
    }

    @Test
    void refusesAPairThatIsNotGoldAndSilver() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long gold = gold(seller);
        long silver = silver(seller);
        long platinum = platinum(seller);

        // Platinum is not offered and cannot be linked: the owner asked for gold and silver only.
        mvc.perform(get(link(gold)).with(seller.token()))
                .andExpect(jsonPath("$.options.length()").value(1))
                .andExpect(jsonPath("$.options[0].id").value(silver));
        for (long[] pair : new long[][] {{gold, platinum}, {silver, platinum}, {platinum, gold}}) {
            mvc.perform(json(put(link(pair[0])), "{\"siblingId\": " + pair[1] + "}").with(seller.token()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("merchant.metal_sibling"));
        }

        // A link written straight into the database is still not shown on the public page.
        jdbc.update("UPDATE products SET metal_sibling_id = ? WHERE id = ?", platinum, gold);
        jdbc.update("UPDATE products SET metal_sibling_id = ? WHERE id = ?", gold, platinum);
        publish(gold);
        publish(platinum);
        mvc.perform(get("/api/v1/products/" + slug(gold)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.metalSibling").doesNotExist());
    }

    @Test
    void deletingOrChangingTheMetalClearsBothSides() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long gold = gold(seller);
        long silver = silver(seller);
        mvc.perform(json(put(link(gold)), "{\"siblingId\": " + silver + "}").with(seller.token()))
                .andExpect(status().isOk());

        // The silver product becomes gold (its variant moves to a gold fineness): two gold products are no pair.
        long variant = jdbc.queryForObject("SELECT id FROM product_variants WHERE product_id = ?", Long.class, silver);
        String toGold = goldProduct(category(), fineness(Metal.GOLD), "450.00")
                .replace("\"variants\": [{", "\"variants\": [{\"id\": " + variant + ", ");
        mvc.perform(json(put("/api/v1/merchant/products/" + silver), toGold).with(seller.token()))
                .andExpect(status().isOk());
        assertThat(siblingOf(gold)).isNull();
        assertThat(siblingOf(silver)).isNull();

        long otherSilver = silver(seller);
        mvc.perform(json(put(link(gold)), "{\"siblingId\": " + otherSilver + "}").with(seller.token()))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/v1/merchant/products/" + otherSilver).with(seller.token()))
                .andExpect(status().is2xxSuccessful());
        assertThat(siblingOf(gold)).isNull();
        assertThat(siblingOf(otherSilver)).isNull();
    }
}
