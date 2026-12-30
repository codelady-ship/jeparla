package az.jeparla.contact;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/** The guided WhatsApp message on PostgreSQL (#361): questions per category, counters and the store's replies. */
@AuthIntegrationTest
class ContactPromptApiTests extends MerchantApiTestBase {

    private static final String ADMIN = "/api/v1/admin/contact-prompts";
    private static final String STORE = "/api/v1/merchant/contact-prompts";

    private static JwtRequestPostProcessor admin(long userId) {
        return jwt().jwt(token -> token.subject(String.valueOf(userId)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private static String text(String az) {
        return "{\"az\": \"%s\", \"en\": \"en\", \"ru\": \"ru\"}".formatted(az);
    }

    private static String prompt(Long categoryId, String title, boolean active, String options) {
        return """
                {"categoryId": %s, "title": %s, "reply": %s, "sizeGuide": false, "preciousOnly": false,
                 "sortOrder": 5, "active": %s, "options": [%s]}
                """.formatted(categoryId, text(title), text("Hazır cavab"), active, options);
    }

    private static String option(Long id, String label) {
        return "{\"id\": %s, \"label\": %s}".formatted(id, text(label));
    }

    /** A listed gold product of the seller in the category. */
    private long listed(Seller seller, long categoryId) throws Exception {
        long id = createProduct(seller, goldProduct(categoryId, fineness(Metal.GOLD), "450.00"));
        jdbc.update("UPDATE products SET status = 'APPROVED', submitted_at = now(), published_at = now() WHERE id = ?", id);
        return id;
    }

    @Test
    void theBuyerIsAskedAboutTheCategoryAndTheStoreSeesWhatWasChosen() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        long category = category();
        long product = listed(seller, category);
        long elsewhere = listed(other, category());
        String created = body(mvc.perform(json(post(ADMIN), prompt(category, "Uzunluq", true,
                option(null, "Qısa") + "," + option(null, "Uzun"))).with(admin(adminId)))
                .andExpect(status().isCreated()).andReturn());
        long id = ((Number) JsonPath.read(created, "$.id")).longValue();
        List<Number> options = JsonPath.read(created, "$.options[*].id");

        mvc.perform(get("/api/v1/products/" + product + "/contact-prompts")).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + id + ")].options.length()").value(2));
        mvc.perform(get("/api/v1/products/" + elsewhere + "/contact-prompts")).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + id + ")]").isEmpty());

        // Both answers of one question and an unknown one: one answer counts.
        mvc.perform(post("/api/v1/products/" + product + "/contact-click")
                        .param("answers", options.get(0) + "," + options.get(1) + ",999999999"))
                .andExpect(status().isNoContent());
        mvc.perform(get(STORE).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + id + ")].clicks").value(1));
        mvc.perform(get(STORE).with(other.token()))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].clicks").value(0));

        // Taking the counted answer away keeps its counter; a hidden question is asked nobody.
        mvc.perform(json(put(ADMIN + "/" + id), prompt(category, "Uzunluq", true,
                option(options.get(1).longValue(), "Uzun") + "," + option(null, "Orta"))).with(admin(adminId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.options.length()").value(2));
        mvc.perform(get(STORE).with(seller.token()))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].clicks").value(1));
        mvc.perform(json(put(ADMIN + "/" + id), prompt(category, "Uzunluq", false,
                option(options.get(1).longValue(), "Uzun") + "," + option(null, "Orta"))).with(admin(adminId)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/v1/products/" + product + "/contact-prompts"))
                .andExpect(jsonPath("$[?(@.id == " + id + ")]").isEmpty());
    }

    @Test
    void aStoreWritesItsOwnReplyAndCanGoBackToTheSuggestion() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        long budget = jdbc.queryForObject("SELECT id FROM contact_prompts WHERE title_en = 'Budget'", Long.class);
        String path = "$[?(@.id == " + budget + ")].reply";

        mvc.perform(json(put(STORE + "/" + budget + "/reply"), "{\"reply\": \" Öz cavabım \"}").with(seller.token()))
                .andExpect(status().isNoContent());
        mvc.perform(get(STORE).with(seller.token())).andExpect(jsonPath(path).value("Öz cavabım"));
        List<Object> others = JsonPath.read(body(mvc.perform(get(STORE).with(other.token())).andReturn()), path);
        assertThat(others).containsExactly((Object) null);

        mvc.perform(json(put(STORE + "/" + budget + "/reply"), "{\"reply\": \"\"}").with(seller.token()))
                .andExpect(status().isNoContent());
        List<Object> own = JsonPath.read(body(mvc.perform(get(STORE).with(seller.token())).andReturn()), path);
        assertThat(own).containsExactly((Object) null);
        mvc.perform(json(put(STORE + "/999999999/reply"), "{\"reply\": \"x\"}").with(seller.token()))
                .andExpect(status().isNotFound());
    }

    @Test
    void onlyAnAdminChangesTheQuestionsAndOnlyWithTheirOwnAnswers() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long adminId = newBuyer();
        String two = option(null, "A") + "," + option(null, "B");
        mvc.perform(get(ADMIN).with(seller.token())).andExpect(status().isForbidden());
        mvc.perform(json(post(ADMIN), prompt(null, "Sual", true, two)).with(seller.token()))
                .andExpect(status().isForbidden());
        mvc.perform(get(STORE)).andExpect(status().isUnauthorized());
        mvc.perform(json(post(ADMIN), prompt(null, "Sual", true, option(null, "A"))).with(admin(adminId)))
                .andExpect(status().isBadRequest());
        mvc.perform(json(post(ADMIN), prompt(999_999_999L, "Sual", true, two)).with(admin(adminId)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("admin.prompt_category"));
        mvc.perform(json(post(ADMIN), prompt(null, "Sual", true, option(1L, "A") + "," + option(null, "B")))
                        .with(admin(adminId)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("admin.prompt_options"));
    }
}
