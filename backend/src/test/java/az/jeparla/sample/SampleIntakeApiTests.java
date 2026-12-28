package az.jeparla.sample;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.CatalogPagesTests;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.web.servlet.ResultActions;

/** What an admin loads of a store himself (#646): a catalog PDF, and whether the store is here already. */
@AuthIntegrationTest
class SampleIntakeApiTests extends MerchantApiTestBase {

    private static final String ADMIN = "/api/v1/admin/sample-stores";

    private long admin;
    private String name;
    private String handle;

    @BeforeEach
    void anAdmin() {
        admin = tx.execute(status -> data.admin().getId());
        String id = UUID.randomUUID().toString().substring(0, 8);
        name = "Uydurma " + id;
        handle = "uydurma." + id;
    }

    @AfterEach
    void nothingLeft() {
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", admin);
        jdbc.update("DELETE FROM sample_stores WHERE name = ?", name);
    }

    private JwtRequestPostProcessor admin() {
        return jwt().jwt(token -> token.subject(String.valueOf(admin)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private ResultActions match(String store, String instagram, String whatsapp) throws Exception {
        return mvc.perform(json(post(ADMIN + "/intake/match"), """
                {"name": "%s", "instagram": "%s", "whatsapp": "%s"}
                """.formatted(store, instagram, whatsapp)).with(admin())).andExpect(status().isOk());
    }

    private String importJson(boolean ownFiles, String slug, String sha256) {
        return """
                {"dryRun": false, "ownFiles": %b, "stores": [{"slug": "%s", "name": "%s", "instagram": "",
                  "whatsapp": "+994500000011", "kind": "PRECIOUS", "products": [
                    {"ref": "01", "nameAz": "Gold ring", "category": "", "metal": "GOLD", "fineness": "585",
                     "price": "365", "images": [{"sha256": "%s", "aiGenerated": true}]}]}]}
                """.formatted(ownFiles, slug, name, sha256);
    }

    private String readPdf() throws Exception {
        byte[] pdf = CatalogPagesTests.catalog();
        String key = JsonPath.read(body(mvc.perform(json(post(ADMIN + "/intake/pdf/uploads"),
                "{\"contentType\": \"application/pdf\", \"sizeBytes\": %d}".formatted(pdf.length)).with(admin()))
                .andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, pdf, "application/pdf");
        String read = body(mvc.perform(json(post(ADMIN + "/intake/pdf"), "{\"key\": \"%s\"}".formatted(key))
                .with(admin())).andExpect(status().isOk()).andReturn());
        assertThat(storage.isStaged(key)).isFalse();
        return read;
    }

    @Test
    void aPhotoOfThePdfBecomesAProductPhotoAndTheImportCanBeUndone() throws Exception {
        String pdf = readPdf();
        Map<String, Object> photo = JsonPath.read(pdf, "$.pages[1].photos[0]");
        assertThat((Object) JsonPath.read(pdf, "$.pages[2].photos[1].key")).isNull();
        String slug = JsonPath.read(body(match(name, "", "").andExpect(jsonPath("$.state").value("NEW"))
                .andReturn()), "$.slug");

        // A package still has to name its Instagram, its category and the post of a price.
        mvc.perform(json(post(ADMIN + "/import"), importJson(false, slug, (String) photo.get("sha256"))).with(admin()))
                .andExpect(jsonPath("$.stores[0].state").value("FAILED"));
        String imported = body(mvc.perform(json(post(ADMIN + "/import"),
                importJson(true, slug, (String) photo.get("sha256"))).with(admin()))
                .andExpect(jsonPath("$.stores[0].state").value("NEW")).andReturn());
        int product = JsonPath.read(imported, "$.stores[0].missing[0].productId");
        mvc.perform(json(post(ADMIN + "/products/" + product + "/images"), """
                {"key": "%s", "sha256": "%s", "position": 0, "aiGenerated": true}
                """.formatted(photo.get("key"), photo.get("sha256"))).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.contains((String) photo.get("key"))).isTrue();

        String known = body(match(name, "", "").andExpect(jsonPath("$.state").value("SAME"))
                .andExpect(jsonPath("$.page.products[0].price").value("365"))
                .andExpect(jsonPath("$.page.products[0].images[0].sha256").value(photo.get("sha256"))).andReturn());
        int id = JsonPath.read(known, "$.id");
        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.page.instagramUrl").doesNotExist());

        mvc.perform(delete(ADMIN + "/" + (id + 1) + "/products/" + product).with(admin()))
                .andExpect(status().isNotFound());
        mvc.perform(delete(ADMIN + "/" + id + "/products/" + product).with(admin()))
                .andExpect(status().isNoContent());
        assertThat(storage.contains((String) photo.get("key"))).isFalse();
        assertThat((List<?>) JsonPath.read(body(match(name, "", "").andReturn()), "$.products")).isEmpty();
    }

    @Test
    void anotherNumberOrAJoinedStoreIsNotTakenForTheSame() throws Exception {
        mvc.perform(json(post(ADMIN), """
                {"name": "%s", "instagram": "@%s", "whatsapp": "+994500000011", "kind": "PRECIOUS"}
                """.formatted(name, handle)).with(admin())).andExpect(status().isCreated());

        match("Başqa ad", "@" + handle, "").andExpect(jsonPath("$.state").value("SAME"));
        String unsure = body(match(name, "", "+994500000022").andExpect(jsonPath("$.state").value("UNSURE")).andReturn());
        assertThat((String) JsonPath.read(unsure, "$.otherSlug")).isNotEqualTo(JsonPath.read(unsure, "$.slug"));

        long joined = seller(SellerKind.PRECIOUS, true).storeId();
        jdbc.update("UPDATE stores SET instagram = ? WHERE id = ?", "joined." + handle.substring(8), joined);
        match("Tamam başqa", "@joined." + handle.substring(8), "").andExpect(jsonPath("$.state").value("JOINED"));
    }

    @Test
    void onlyAnAdminReadsFiles() throws Exception {
        for (String path : List.of("/intake/match", "/intake/pdf")) {
            mvc.perform(json(post(ADMIN + path), "{\"key\": \"samples/pdf/x.pdf\"}").with(merchant(newMerchant())))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(json(post(ADMIN + "/intake/pdf"), "{\"key\": \"drafts/1/x.pdf\"}").with(admin()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("merchant.pdf_key"));
    }
}
