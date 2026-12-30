package az.jeparla.sample;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.TestVideos;
import com.jayway.jsonpath.JsonPath;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Sample store pages (#646): import, the public page, requests, and the link that hands the page over. */
@AuthIntegrationTest
class SampleApiTests extends MerchantApiTestBase {

    private static final String ADMIN = "/api/v1/admin/sample-stores";
    private static final String PUBLIC = "/api/v1/sample-stores";

    @Autowired
    private SampleCleanupJob cleanup;

    private long admin;
    private String slug;
    private byte[] original;
    private byte[] studio;

    @BeforeEach
    void aPackage() throws Exception {
        admin = tx.execute(status -> data.admin().getId());
        slug = "sample-" + UUID.randomUUID().toString().substring(0, 8);
        original = png(600, 750);
        studio = png(800, 1000);
    }

    /** Other tests of this database count the active admins, and the public list is shared. */
    @AfterEach
    void nothingLeft() {
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", admin);
        jdbc.update("DELETE FROM sample_stores WHERE slug = ?", slug);
    }

    private JwtRequestPostProcessor admin() {
        return jwt().jwt(token -> token.subject(String.valueOf(admin)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    /** Requests of one test come from their own address: the public limits are per IP. */
    private static RequestPostProcessor from(String ip) {
        return request -> {
            request.setRemoteAddr(ip);
            return request;
        };
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    private String packageJson(boolean dryRun, String weight) throws Exception {
        return """
                {"dryRun": %b, "stores": [{"slug": "%s", "name": "Nümunə Zərgər", "instagram": "@numune.zerger",
                  "whatsapp": "+994501112233", "city": "", "address": "", "kind": "PRECIOUS",
                  "descriptionAz": "Qızıl zərgərlik mağazası.", "products": [
                    {"ref": "01", "nameAz": "Kulonlu sep", "category": "boyunbagilar", "metal": "GOLD",
                     "fineness": "", "weightGrams": "%s", "price": "185", "postDate": "2026-12-26",
                     "postUrl": "https://www.instagram.com/p/DhbJAh3oBqa/",
                     "images": [{"sha256": "%s", "aiGenerated": true}, {"sha256": "%s", "aiGenerated": false}]}]}]}
                """.formatted(dryRun, slug, weight, sha256(studio), sha256(original));
    }

    private MvcResult runImport(String json) throws Exception {
        return mvc.perform(json(post(ADMIN + "/import"), json).with(admin())).andExpect(status().isOk()).andReturn();
    }

    private String state(MvcResult result) throws Exception {
        return JsonPath.read(body(result), "$.stores[0].state");
    }

    private void upload(MvcResult imported) throws Exception {
        List<Map<String, Object>> missing = JsonPath.read(body(imported), "$.stores[0].missing");
        for (Map<String, Object> image : missing) {
            byte[] bytes = (Boolean) image.get("aiGenerated") ? studio : original;
            assertThat(image.get("sha256")).isEqualTo(sha256(bytes));
            String url = ADMIN + "/products/" + image.get("productId") + "/images";
            String key = JsonPath.read(body(mvc.perform(json(post(url + "/uploads"),
                    "{\"contentType\": \"image/png\", \"sizeBytes\": %d}".formatted(bytes.length)).with(admin()))
                    .andExpect(status().isOk()).andReturn()), "$.key");
            storage.put(key, bytes, "image/png");
            mvc.perform(json(post(url), """
                    {"key": "%s", "sha256": "%s", "position": %s, "aiGenerated": %s}
                    """.formatted(key, image.get("sha256"), image.get("position"), image.get("aiGenerated")))
                    .with(admin())).andExpect(status().isNoContent());
        }
    }

    private long sampleId() {
        return jdbc.queryForObject("SELECT id FROM sample_stores WHERE slug = ?", Long.class, slug);
    }

    /** An imported page with both photos, shown on the site. */
    private long openPage() throws Exception {
        upload(runImport(packageJson(false, "")));
        long id = sampleId();
        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isOk());
        return id;
    }

    private String token(long id) throws Exception {
        String url = JsonPath.read(body(mvc.perform(post(ADMIN + "/" + id + "/link").with(admin()))
                .andExpect(status().isOk()).andReturn()), "$.url");
        assertThat(url).contains("/az/sell/chat#token=");
        return url.substring(url.indexOf("#token=") + 7);
    }

    private static String claimJson(String token) {
        return storeJson("Nümunə Zərgər", SellerKind.PRECIOUS).strip().replaceAll("}$",
                ", \"sampleToken\": \"" + token + "\"}");
    }

    private long notices(String kind) {
        return jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = ?", Long.class,
                admin, kind);
    }

    @Test
    void thePreviewChangesNothingAndTheSamePackageTwiceMakesNoDuplicates() throws Exception {
        MvcResult preview = runImport(packageJson(true, ""));
        assertThat(state(preview)).isEqualTo("NEW");
        assertThat((Integer) JsonPath.read(body(preview), "$.stores[0].photosToUpload")).isEqualTo(2);
        assertThat((Integer) JsonPath.read(body(preview), "$.stores[0].gaps.weight")).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM sample_stores WHERE slug = ?", Long.class, slug)).isZero();

        upload(runImport(packageJson(false, "")));
        MvcResult again = runImport(packageJson(false, ""));
        assertThat(state(again)).isEqualTo("SAME");
        assertThat((List<?>) JsonPath.read(body(again), "$.stores[0].missing")).isEmpty();
        assertThat(state(runImport(packageJson(false, "3.46")))).isEqualTo("CHANGED");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM sample_products WHERE sample_store_id = ?", Long.class,
                sampleId())).isEqualTo(1);
    }

    /** The package with a clip of the product; null leaves the column empty. */
    private String videoPackage(byte[] video, boolean ai) throws Exception {
        String cell = video == null ? "null" : "{\"sha256\": \"%s\", \"aiGenerated\": %b}".formatted(sha256(video), ai);
        return packageJson(false, "").replace("\"images\": [", "\"video\": " + cell + ", \"images\": [");
    }

    private ResultActions attachVideo(Object productId, byte[] bytes, String sha256)
            throws Exception {
        String url = ADMIN + "/products/" + productId + "/video";
        String key = JsonPath.read(body(mvc.perform(json(post(url + "/uploads"),
                "{\"contentType\": \"video/mp4\", \"sizeBytes\": %d}".formatted(bytes.length)).with(admin()))
                .andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, bytes, "video/mp4");
        return mvc.perform(json(post(url), """
                {"key": "%s", "sha256": "%s", "aiGenerated": true}
                """.formatted(key, sha256)).with(admin()));
    }

    @Test
    void aProductHasOneCheckedVideoThatGoesWithThePage() throws Exception {
        byte[] video = TestVideos.mp4(15_000, 720, 900);
        MvcResult imported = runImport(videoPackage(video, true));
        upload(imported);
        assertThat((Integer) JsonPath.read(body(imported), "$.stores[0].videosToUpload")).isEqualTo(1);
        Map<String, Object> missing = JsonPath.read(body(imported), "$.stores[0].missingVideos[0]");
        Object product = missing.get("productId");
        long id = sampleId();
        String uploads = ADMIN + "/products/" + product + "/video/uploads";
        mvc.perform(json(post(uploads), "{\"contentType\": \"video/mp4\", \"sizeBytes\": 5000}")
                .with(merchant(newMerchant()))).andExpect(status().isForbidden());
        mvc.perform(json(post(uploads), "{\"contentType\": \"video/quicktime\", \"sizeBytes\": 5000}").with(admin()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("merchant.video_type"));
        mvc.perform(json(post(uploads), "{\"contentType\": \"video/mp4\", \"sizeBytes\": 8388609}").with(admin()))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("merchant.video_size"));

        byte[] tooLong = TestVideos.mp4(15_501, 720, 900);
        attachVideo(product, tooLong, sha256(tooLong)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.video_duration"));
        attachVideo(product, original, sha256(original)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.video_type"));
        attachVideo(product, video, sha256(original)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("sample.video_changed"));
        assertThat(storage.publicKeys("samples/" + id + "/video/")).isEmpty();

        attachVideo(product, video, sha256(video)).andExpect(status().isNoContent());
        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isOk());
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].video.contentType").value("video/mp4"))
                .andExpect(jsonPath("$.products[0].video.durationMs").value(15_000))
                .andExpect(jsonPath("$.products[0].video.aiGenerated").value(true));
        assertThat(state(runImport(videoPackage(video, true)))).isEqualTo("SAME");

        // Another clip replaces it, an empty cell removes it, and the files go too.
        byte[] other = TestVideos.mp4(9_000, 720, 900);
        MvcResult replaced = runImport(videoPackage(other, true));
        assertThat(state(replaced)).isEqualTo("CHANGED");
        assertThat(storage.publicKeys("samples/" + id + "/video/")).isEmpty();
        attachVideo(product, other, sha256(other)).andExpect(status().isNoContent());
        assertThat(state(runImport(videoPackage(null, false)))).isEqualTo("CHANGED");
        assertThat(storage.publicKeys("samples/" + id + "/video/")).isEmpty();

        runImport(videoPackage(video, true));
        attachVideo(product, video, sha256(video)).andExpect(status().isNoContent());
        mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.publicKeys("samples/" + id + "/")).isEmpty();
    }

    @Test
    void aBadCellFailsItsStoreOnly() throws Exception {
        MvcResult result = runImport(packageJson(false, "abc"));
        assertThat(state(result)).isEqualTo("FAILED");
        assertThat((String) JsonPath.read(body(result), "$.stores[0].errors[0].field")).isEqualTo("weight_g");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM sample_stores WHERE slug = ?", Long.class, slug)).isZero();
    }

    @Test
    void aPageIsPublicOnlyWhileTheAdminShowsIt() throws Exception {
        MvcResult imported = runImport(packageJson(false, ""));
        long id = sampleId();
        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("sample.empty"));
        upload(imported);
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());

        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isOk());
        mvc.perform(get(PUBLIC)).andExpect(jsonPath("$[*].slug", hasItem(slug)));
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.whatsapp").value("+994501112233"))
                .andExpect(jsonPath("$.products", hasSize(1)))
                .andExpect(jsonPath("$.products[0].weightGrams").isEmpty())
                .andExpect(jsonPath("$.products[0].fineness").isEmpty())
                .andExpect(jsonPath("$.products[0].price.amount").value("185.00"))
                .andExpect(jsonPath("$.products[0].postDate").value("2026-12-26"))
                .andExpect(jsonPath("$.products[0].images[*].width", contains(800, 600)));

        // The site puts it in its lists; the API's own catalog has joined stores only.
        mvc.perform(get("/api/v1/stores")).andExpect(jsonPath("$[*].slug", not(hasItem(slug))));
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isNotFound());

        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": false}").with(admin()))
                .andExpect(status().isOk());
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());
        mvc.perform(get(PUBLIC)).andExpect(jsonPath("$[*].slug", not(hasItem(slug))));

        List<String> files = storage.publicKeys("samples/" + id + "/");
        assertThat(files).hasSize(2);
        mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.publicKeys("samples/" + id + "/")).isEmpty();
        assertThat(files).noneMatch(storage::isPrivate);
        assertThat(jdbc.queryForList("SELECT action FROM audit_logs WHERE target_type = 'SAMPLE_STORE' AND target_id = ?"
                + " ORDER BY id", String.class, String.valueOf(id))).containsExactly("SAMPLE_STORE_IMPORTED",
                "SAMPLE_STORE_OPENED", "SAMPLE_STORE_HIDDEN", "SAMPLE_STORE_DELETED");
    }

    private void showProduct(long id, long productId, boolean open) throws Exception {
        mvc.perform(json(put(ADMIN + "/" + id + "/products/" + productId + "/status"), "{\"open\": " + open + "}")
                .with(admin())).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].hiddenBy").value(open ? null : "ADMIN"))
                .andExpect(jsonPath("$.page.products", hasSize(open ? 1 : 0)));
    }

    @Test
    void anUndoneImportLeavesADraftThatTheNextOneMayOpen() throws Exception {
        long id = openPage();
        String url = ADMIN + "/" + id + "/status";
        mvc.perform(json(put(url), "{\"open\": false, \"draft\": true}").with(admin())).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"));
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());
        mvc.perform(json(put(url), "{\"open\": false}").with(admin())).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("HIDDEN"));
    }

    /** The same store, its only product waiting for a photo. */
    private String waitingPackage(boolean dryRun) {
        return """
                {"dryRun": %b, "stores": [{"slug": "%s", "name": "Nümunə Zərgər", "instagram": "@numune.zerger",
                  "whatsapp": "+994501112233", "kind": "PRECIOUS", "descriptionAz": "Qızıl zərgərlik mağazası.",
                  "products": [], "waiting": ["01", "02"]}]}
                """.formatted(dryRun, slug);
    }

    @Test
    void anAdminHidesOneProductAndAnImportDoesNotShowIt() throws Exception {
        long id = openPage();
        long product = jdbc.queryForObject("SELECT id FROM sample_products WHERE sample_store_id = ?", Long.class, id);
        String url = ADMIN + "/" + id + "/products/" + product + "/status";
        mvc.perform(json(put(url), "{\"open\": false}").with(merchant(newMerchant())))
                .andExpect(status().isForbidden());
        mvc.perform(json(put(ADMIN + "/" + (id + 1_000_000) + "/products/" + product + "/status"), "{\"open\": false}")
                .with(admin())).andExpect(status().isNotFound());

        showProduct(id, product, false);
        // Nothing is left to show, also in the list that fills the catalog, the search and the product pages.
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());
        mvc.perform(get(PUBLIC)).andExpect(jsonPath("$[*].slug", not(hasItem(slug))));
        assertThat(state(runImport(packageJson(false, "")))).isEqualTo("SAME");
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());
        showProduct(id, product, true);
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk()).andExpect(jsonPath("$.products", hasSize(1)));
        assertThat(jdbc.queryForList("SELECT action FROM audit_logs WHERE target_type = 'SAMPLE_STORE' AND target_id = ?"
                + " AND action LIKE 'SAMPLE_PRODUCT%' ORDER BY id", String.class, String.valueOf(id)))
                .containsExactly("SAMPLE_PRODUCT_HIDDEN", "SAMPLE_PRODUCT_SHOWN");
    }

    @Test
    void searchFindsPreparedProductsLikeListedOnes() throws Exception {
        long id = openPage();
        String ours = "$[?(@.store == '" + slug + "')].ref";
        // Its name, a typo of it, its category, and a synonym of the category (V11).
        for (String q : List.of("kulonlu", "kulonlo", "necklaces", "колье", "kulonlu numune")) {
            mvc.perform(get("/api/v1/search/samples").param("q", q)).andExpect(status().isOk())
                    .andExpect(jsonPath(ours, contains("01")));
        }
        for (String q : List.of("bijuteriya", "kulonlu zzzqqq", "", "  ")) {
            mvc.perform(get("/api/v1/search/samples").param("q", q)).andExpect(status().isOk())
                    .andExpect(jsonPath(ours, hasSize(0)));
        }
        jdbc.update("UPDATE sample_products SET metal = NULL, fineness = NULL, material = 'STAINLESS_STEEL'"
                + " WHERE sample_store_id = ?", id);
        mvc.perform(get("/api/v1/search/samples").param("q", "bijuteriya"))
                .andExpect(jsonPath(ours, contains("01")));
        // The words of the material, though the name has none (#700); a coating is not gold.
        jdbc.update("UPDATE sample_products SET material = 'PEARL' WHERE sample_store_id = ?", id);
        for (String q : List.of("mirvari", "pearl", "жемчуг")) {
            mvc.perform(get("/api/v1/search/samples").param("q", q)).andExpect(jsonPath(ours, contains("01")));
        }
        jdbc.update("UPDATE sample_products SET material = 'GOLD_PLATED' WHERE sample_store_id = ?", id);
        mvc.perform(get("/api/v1/search/samples").param("q", "qızıl")).andExpect(jsonPath(ours, hasSize(0)));

        jdbc.update("UPDATE sample_products SET hidden_by = 'ADMIN' WHERE sample_store_id = ?", id);
        mvc.perform(get("/api/v1/search/samples").param("q", "kulonlu")).andExpect(jsonPath(ours, hasSize(0)));
        mvc.perform(get("/api/v1/search/samples").param("q", "a".repeat(101))).andExpect(status().isBadRequest());
    }

    @Test
    void aProductThatWaitsForAPhotoAgainIsHiddenUntilItHasOne() throws Exception {
        openPage();
        MvcResult preview = runImport(waitingPackage(true));
        assertThat((Integer) JsonPath.read(body(preview), "$.stores[0].productsHidden")).isEqualTo(1);
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk());

        assertThat(state(runImport(waitingPackage(false)))).isEqualTo("CHANGED");
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());
        // The page an import is undone to says so, or the undo would show it (#686).
        mvc.perform(json(post(ADMIN + "/intake/match"), "{\"slug\": \"" + slug + "\"}").with(admin()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.page.waiting", contains("01")));
        assertThat(state(runImport(waitingPackage(false)))).isEqualTo("SAME");

        MvcResult back = runImport(packageJson(false, ""));
        assertThat(state(back)).isEqualTo("CHANGED");
        assertThat((List<?>) JsonPath.read(body(back), "$.stores[0].missing")).isEmpty();
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk()).andExpect(jsonPath("$.products", hasSize(1)));
    }

    /** #735: a product without a photo is not on the page, but its store sees it with the link and in its chat. */
    @Test
    void aProductWithoutAPhotoIsKeptForTheStoreAndShownWithItsLink() throws Exception {
        long id = openPage();
        String bare = ", {\"ref\": \"02\", \"nameAz\": \"Hamar üzük\", \"category\": \"uzukler\", \"metal\": \"GOLD\","
                + " \"fineness\": \"585\", \"images\": []}], \"waiting\": [\"02\"]}]}";
        String both = packageJson(false, "").strip().replaceAll("]}]}$", Matcher.quoteReplacement(bare));
        assertThat(state(runImport(both.replace("\"waiting\": [\"02\"]", "\"waiting\": []")))).isEqualTo("FAILED");
        MvcResult imported = runImport(both);
        assertThat((Integer) JsonPath.read(body(imported), "$.stores[0].productsNew")).isEqualTo(1);
        assertThat((Integer) JsonPath.read(body(imported), "$.stores[0].photosToUpload")).isZero();
        assertThat(state(runImport(both))).isEqualTo("SAME");
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(jsonPath("$.products[*].ref", contains("01")));
        long product = jdbc.queryForObject("SELECT id FROM sample_products WHERE sample_store_id = ? AND ref = '02'",
                Long.class, id);
        mvc.perform(json(put(ADMIN + "/" + id + "/products/" + product + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("sample.empty"));

        // Waiting again, the first product keeps its photos, but the link shows neither product with one.
        String token = token(id);
        String url = PUBLIC + "/invite";
        mvc.perform(json(post(url), "{\"token\": \"" + token + "\"}").with(from("203.0.113.72")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.productCount").value(2))
                .andExpect(jsonPath("$.products[0].image.width").value(800))
                .andExpect(jsonPath("$.products[0].ownPhoto").value(true))
                .andExpect(jsonPath("$.products[0].price.amount").value("185.00"))
                .andExpect(jsonPath("$.products[1].name.az").value("Hamar üzük"))
                .andExpect(jsonPath("$.products[1].fineness").value(585))
                .andExpect(jsonPath("$.products[1].categorySlug").isEmpty())
                .andExpect(jsonPath("$.products[1].weightGrams").isEmpty())
                .andExpect(jsonPath("$.products[1].image").isEmpty())
                .andExpect(jsonPath("$.products[1].ownPhoto").value(false));
        runImport(waitingPackage(false));
        mvc.perform(json(post(url), "{\"token\": \"" + token + "\"}").with(from("203.0.113.72")))
                .andExpect(jsonPath("$.products[0].image").isEmpty());

        long owner = newMerchant();
        mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token)).with(merchant(owner)))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/merchant/drafts").with(merchant(owner)))
                .andExpect(jsonPath("$[*].suggestedName", hasItem("Hamar üzük")))
                .andExpect(jsonPath("$[*].pageText", hasItem("Hamar üzük\nKateqoriya: uzukler\nMetal: Qızıl 585")));
    }

    /** #738: the photo of an import that was undone does not stay with a product that waits for one. */
    @Test
    void anUndoneImportTakesItsPhotoFromAWaitingProduct() throws Exception {
        String bare = packageJson(false, "").strip().replaceAll("\"images\": \\[.*", Matcher.quoteReplacement(
                "\"images\": []}], \"waiting\": [\"01\"]}]}"));
        runImport(bare);
        upload(runImport(packageJson(false, "")));
        long id = sampleId();
        assertThat(storage.publicKeys("samples/" + id + "/")).hasSize(2);
        runImport(bare.replace("\"dryRun\"", "\"undo\": true, \"dryRun\""));
        assertThat(storage.publicKeys("samples/" + id + "/")).isEmpty();
        mvc.perform(json(post(ADMIN + "/intake/match"), "{\"slug\": \"" + slug + "\"}").with(admin()))
                .andExpect(jsonPath("$.page.waiting", contains("01")))
                .andExpect(jsonPath("$.page.products[0].images", hasSize(0)));
    }

    /** #744: the hours the store announces; a package without them keeps them, an unreadable value is refused. */
    @Test
    void aPreparedPageShowsTheHoursOfItsPackage() throws Exception {
        String with = packageJson(false, "3.2").replace("\"descriptionAz\": \"Qızıl zərgərlik",
                "\"openingHours\": \"Mo-Su 10:00-18:00\", \"descriptionAz\": \"Qızıl zərgərlik");
        runImport(with);
        assertThat(hours()).isEqualTo("Mo-Su 10:00-18:00");
        assertThat(state(runImport(packageJson(false, "3.2")))).isEqualTo(state(runImport(with)));
        assertThat(hours()).isEqualTo("Mo-Su 10:00-18:00");
        runImport(with.replace("Mo-Su 10:00-18:00", "09:00-19:00"));
        assertThat(hours()).isEqualTo("09:00-19:00");
        runImport(with.replace("Mo-Su 10:00-18:00", "axşama qədər"));
        assertThat(hours()).isEqualTo("09:00-19:00");
    }

    private String hours() {
        return jdbc.queryForObject("SELECT opening_hours FROM sample_stores WHERE slug = ?", String.class, slug);
    }

    /** #742: the skin mask of a photo is deleted with it. */
    @Test
    void aDeletedPageTakesItsSkinMasksWithIt() throws Exception {
        long id = openPage();
        String mask = "samples/" + id + "/skin/mask.png";
        storage.putPrivate(mask, studio, "image/png");
        storage.publishPrivate(mask, mask);
        storage.deletePrivate(mask);
        jdbc.update("UPDATE sample_images SET skin_mask_key = ?, skin_checked_at = now() WHERE ai_generated"
                + " AND storage_key LIKE ?", mask, "samples/" + id + "/%");
        mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.publicKeys("samples/" + id + "/")).isEmpty();
    }

    /** Better photos of a page that is already on the site: the page and its take-over link stay as they are. */
    @Test
    void aNewPackageReplacesPhotosWhileThePageStaysOpenAndItsLinkWorks() throws Exception {
        long id = openPage();
        String token = token(id);
        String url = PUBLIC + "/" + slug;

        // The other order of the same two files: nothing to send, and the AI (model) photo still leads the page.
        String first = "{\"sha256\": \"" + sha256(studio) + "\", \"aiGenerated\": true}";
        String second = "{\"sha256\": \"" + sha256(original) + "\", \"aiGenerated\": false}";
        String turned = packageJson(false, "").replace(first + ", " + second, second + ", " + first);
        assertThat(turned).isNotEqualTo(packageJson(false, ""));
        MvcResult moved = runImport(turned);
        assertThat(state(moved)).isEqualTo("CHANGED");
        assertThat((List<?>) JsonPath.read(body(moved), "$.stores[0].missing")).isEmpty();
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].images[*].width", contains(800, 600)));

        // One file is another now: only it is asked for, and the old one is gone.
        List<String> before = storage.publicKeys("samples/" + id + "/");
        byte[] old = studio;
        studio = png(900, 1125);
        assertThat(sha256(studio)).isNotEqualTo(sha256(old));
        MvcResult replaced = runImport(packageJson(false, ""));
        assertThat((List<?>) JsonPath.read(body(replaced), "$.stores[0].missing")).hasSize(1);
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].images[*].width", contains(600)));
        upload(replaced);
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].images[*].width", contains(900, 600)));
        assertThat(storage.publicKeys("samples/" + id + "/")).hasSize(2).isNotEqualTo(before);

        mvc.perform(json(post(PUBLIC + "/invite"), "{\"token\": \"" + token + "\"}").with(from("203.0.113.71")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Nümunə Zərgər"));
    }

    @Test
    void onlyAnAdminMayTouchThePages() throws Exception {
        long seller = newMerchant();
        mvc.perform(get(ADMIN)).andExpect(status().isUnauthorized());
        mvc.perform(get(ADMIN).with(merchant(seller))).andExpect(status().isForbidden());
        mvc.perform(json(post(ADMIN + "/import"), packageJson(false, "")).with(merchant(seller)))
                .andExpect(status().isForbidden());
    }

    @Test
    void anUploadedFileMustBeThePhotoOfThePackage() throws Exception {
        MvcResult imported = runImport(packageJson(false, ""));
        int product = JsonPath.read(body(imported), "$.stores[0].missing[0].productId");
        String url = ADMIN + "/products/" + product + "/images";
        String key = JsonPath.read(body(mvc.perform(json(post(url + "/uploads"),
                "{\"contentType\": \"image/png\", \"sizeBytes\": 100}").with(admin())).andReturn()), "$.key");
        storage.put(key, original, "image/png");
        mvc.perform(json(post(url), "{\"key\": \"%s\", \"sha256\": \"%s\", \"position\": 0, \"aiGenerated\": true}"
                .formatted(key, sha256(studio))).with(admin())).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("sample.image_changed"));
        assertThat(storage.contains(key)).isFalse();
        assertThat(storage.isStaged(key)).isFalse();
        mvc.perform(json(post(url + "/uploads"), "{\"contentType\": \"text/html\", \"sizeBytes\": 100}").with(admin()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void aRequestReachesTheAdminsOnce() throws Exception {
        long id = openPage();
        String request = "{\"kind\": \"REMOVE\", \"phone\": \"050 765 43 21\", \"note\": \"Silin\"}";
        for (int i = 0; i < 2; i++) {
            mvc.perform(json(post(PUBLIC + "/" + slug + "/requests"), request).with(from("203.0.113.61")))
                    .andExpect(status().isNoContent());
        }
        assertThat(notices("SAMPLE_REMOVAL_REQUESTED")).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT body FROM notifications WHERE user_id = ? AND kind = ?", String.class,
                admin, "SAMPLE_REMOVAL_REQUESTED")).doesNotContain("7654321");
        long requestId = jdbc.queryForObject("SELECT id FROM sample_requests WHERE sample_store_id = ?", Long.class, id);
        mvc.perform(delete(ADMIN + "/" + id + "/requests/" + requestId).with(admin())).andExpect(status().isOk())
                .andExpect(jsonPath("$.requests", hasSize(0)));
    }

    /** Made-up "this is my store" requests must not keep a store from asking for its page to go. */
    @Test
    void manyOwnerRequestsDoNotBlockARemoval() throws Exception {
        long id = openPage();
        jdbc.update("""
                INSERT INTO sample_requests (sample_store_id, kind, phone, created_at)
                SELECT ?, 'OWNER', '+99450' || (1000000 + n), now() FROM generate_series(1, 20) n
                """, id);
        String url = PUBLIC + "/" + slug + "/requests";
        mvc.perform(json(post(url), "{\"kind\": \"OWNER\", \"phone\": \"050 765 43 21\"}").with(from("203.0.113.64")))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("sample.requests_full"));
        mvc.perform(json(post(url), "{\"kind\": \"REMOVE\", \"phone\": \"050 765 43 21\"}").with(from("203.0.113.64")))
                .andExpect(status().isNoContent());
        assertThat(notices("SAMPLE_REMOVAL_REQUESTED")).isEqualTo(1);
    }

    @Test
    void aProductWithOnlyAnAiPhotoComesWithItsValuesAndAsksForAPhoto() throws Exception {
        String onlyStudio = packageJson(false, "3.5").replace("\"fineness\": \"\"", "\"fineness\": \"585\"")
                .replace(", {\"sha256\": \"" + sha256(original) + "\", \"aiGenerated\": false}", "");
        assertThat(onlyStudio).doesNotContain(sha256(original));
        upload(runImport(onlyStudio));
        String token = token(sampleId());
        mvc.perform(json(post(PUBLIC + "/invite"), "{\"token\": \"" + token + "\"}").with(from("203.0.113.65")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.productCount").value(1));

        long owner = newMerchant();
        long storeId = id(mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token)).with(merchant(owner)))
                .andExpect(status().isCreated()).andReturn());
        String drafts = body(mvc.perform(get("/api/v1/merchant/drafts").with(merchant(owner)))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].source").value("TEXT"))
                .andExpect(jsonPath("$[0].imageUrl").isEmpty())
                .andExpect(jsonPath("$[0].suggestedName").value("Kulonlu sep"))
                .andExpect(jsonPath("$[0].suggestedPrice").value("185.00"))
                .andExpect(jsonPath("$[0].suggestedWeight").value("3.500"))
                .andExpect(jsonPath("$[0].pageText").value(containsString("585"))).andReturn());
        // No photo of the store waits for the admins to prepare.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM product_drafts WHERE store_id = ? AND image_key IS NOT NULL",
                Long.class, storeId)).isZero();

        int draft = JsonPath.read(drafts, "$[0].id");
        mvc.perform(delete("/api/v1/merchant/drafts/" + draft).with(merchant(owner)))
                .andExpect(status().isNoContent());
    }

    /** The admin turned its photo down: the store gets the values and gives its own photo. */
    @Test
    void aHiddenProductComesWithoutItsPhoto() throws Exception {
        long id = openPage();
        showProduct(id, jdbc.queryForObject("SELECT id FROM sample_products WHERE sample_store_id = ?", Long.class, id),
                false);
        String token = token(id);
        mvc.perform(json(post(PUBLIC + "/invite"), "{\"token\": \"" + token + "\"}").with(from("203.0.113.66")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.productCount").value(1));
        long owner = newMerchant();
        mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token)).with(merchant(owner)))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/merchant/drafts").with(merchant(owner))).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].source").value("TEXT"))
                .andExpect(jsonPath("$[0].imageUrl").isEmpty());
    }

    @Test
    void theLinkHandsThePageOverOnceAndTheStoreWaitsForApproval() throws Exception {
        long id = openPage();
        String token = token(id);
        assertThat(jdbc.queryForObject("SELECT link_hash FROM sample_stores WHERE id = ?", String.class, id))
                .isNotEqualTo(token);
        mvc.perform(json(post(PUBLIC + "/invite"), "{\"token\": \"" + token + "\"}").with(from("203.0.113.62")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Nümunə Zərgər"))
                .andExpect(jsonPath("$.whatsapp").value("+994 50 *** ** 33"))
                .andExpect(jsonPath("$.productCount").value(1));

        long owner = newMerchant();
        long storeId = id(mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token)).with(merchant(owner)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.slug").value(slug))
                .andExpect(jsonPath("$.status").value("PENDING")).andReturn());

        mvc.perform(get("/api/v1/merchant/drafts").with(merchant(owner))).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].suggestedName").value("Kulonlu sep"))
                .andExpect(jsonPath("$[0].suggestedPrice").value("185.00"))
                .andExpect(jsonPath("$[0].suggestedWeight").isEmpty());
        assertThat(jdbc.queryForObject("SELECT width FROM product_drafts WHERE store_id = ?", Integer.class, storeId))
                .as("the store's own photo, not the AI one").isEqualTo(600);
        assertThat(notices("SAMPLE_STORE_CLAIMED")).isEqualTo(1);

        // Once only, and nothing of the store is public before an admin approves it; the sample stays meanwhile.
        mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token)).with(merchant(newMerchant())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("sample.link_invalid"));
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isNotFound());
        assertThat(body(mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk()).andReturn()))
                .as("the number typed with the link never reaches a buyer before the approval")
                .doesNotContain("501234567");
        assertThat(state(runImport(packageJson(false, "9")))).isEqualTo("CLAIMED");
        mvc.perform(get(ADMIN).with(admin()))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].claim.samePhone", contains(false)))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].claim.whatsapp", contains("+994501234567")))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].whatsapp", contains("+994501112233")));

        jdbc.update("UPDATE stores SET status = 'APPROVED', approved_at = now() WHERE id = ?", storeId);
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk());
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());

        // The draft photo is the store's now: deleting the old page leaves it.
        String key = jdbc.queryForObject("SELECT image_key FROM product_drafts WHERE store_id = ?", String.class,
                storeId);
        mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.isPrivate(key)).isTrue();
    }

    @Test
    void theNumberOfThePageOnTheStoreAloneIsNotAMatch() throws Exception {
        long id = openPage();
        long owner = newMerchant();
        // The link shows the page's number, so a stranger can give it as the store's WhatsApp.
        String claim = claimJson(token(id)).replace("050 123 45 67", "050 111 22 33");
        jdbc.update("UPDATE users SET phone = '+994559998877' WHERE id = ?", owner);
        mvc.perform(json(post("/api/v1/merchant/stores"), claim).with(merchant(owner))).andExpect(status().isCreated());
        String same = "$[?(@.id == " + id + ")].claim.samePhone";
        mvc.perform(get(ADMIN).with(admin())).andExpect(jsonPath(same, contains(false)));

        jdbc.update("UPDATE users SET phone = NULL WHERE id = ?", owner);
        mvc.perform(get(ADMIN).with(admin())).andExpect(jsonPath(same, contains(true)));
    }

    @Test
    void aRefusedStoreGivesThePageBack() throws Exception {
        long id = openPage();
        long stranger = newMerchant();
        long first = id(mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token(id)))
                .with(merchant(stranger))).andExpect(status().isCreated()).andReturn());
        mvc.perform(post(ADMIN + "/" + id + "/link").with(admin())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("sample.claimed"));

        jdbc.update("UPDATE stores SET status = 'REJECTED', status_note = 'Başqa adam' WHERE id = ?", first);
        long owner = newMerchant();
        mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token(id))).with(merchant(owner)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.slug").value(slug));
        mvc.perform(get("/api/v1/merchant/drafts").with(merchant(owner))).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/v1/merchant/drafts").with(merchant(stranger))).andExpect(jsonPath("$", hasSize(0)));
    }

    private void decide(long store, String status) throws Exception {
        mvc.perform(json(post("/api/v1/admin/stores/" + store + "/status"),
                "{\"status\": \"%s\", \"reason\": \"Bu mağazanın sahibi deyil\"}".formatted(status)).with(admin()))
                .andExpect(status().isOk());
    }

    private Seller claim(long id) throws Exception {
        long owner = newMerchant();
        return sellerOf(owner, id(mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token(id)))
                .with(merchant(owner))).andExpect(status().isCreated()).andReturn()));
    }

    private int onlyDraft(Seller seller, String source) throws Exception {
        return JsonPath.read(body(mvc.perform(get("/api/v1/merchant/drafts").with(seller.token()))
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].source").value(source)).andReturn()),
                "$[0].id");
    }

    private void waiting(int products) throws Exception {
        mvc.perform(get(PUBLIC)).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.slug == '" + slug + "' && @.joined == true)].products[*]",
                        hasSize(products)));
    }

    /** A gold product with the photo of the draft; the store has said the fineness and the weight. */
    private long finish(Seller seller, long draft) throws Exception {
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "185.00"));
        mvc.perform(json(post("/api/v1/merchant/products/" + product + "/images/from-draft"),
                "{\"draftId\": %d}".formatted(draft)).with(seller.token())).andExpect(status().isCreated());
        return product;
    }

    /** The photos of a product in their order: {@code samples/...} keys are the prepared ones. */
    private List<Map<String, Object>> photos(long product) {
        return jdbc.queryForList("""
                SELECT id, width, ai_generated, storage_key LIKE 'samples/%' AS shared FROM product_images
                WHERE product_id = ? ORDER BY sort_order
                """, product);
    }

    private long pageWithVideo() throws Exception {
        byte[] video = TestVideos.mp4(9_000, 720, 900);
        MvcResult imported = runImport(videoPackage(video, true));
        upload(imported);
        attachVideo(JsonPath.read(body(imported), "$.stores[0].missingVideos[0].productId"), video, sha256(video))
                .andExpect(status().isNoContent());
        long id = sampleId();
        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isOk());
        return id;
    }

    @Test
    void theAddressAlwaysAnswersAndAnUnfinishedProductStaysOnTheApprovedStoresPage() throws Exception {
        long id = pageWithVideo();
        Seller seller = claim(id);
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk());
        waiting(0);

        decide(seller.storeId(), "APPROVED");
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk());
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isNotFound());
        waiting(1);
        String joined = "$[?(@.slug == '" + slug + "')]";
        mvc.perform(get(PUBLIC)).andExpect(jsonPath(joined + ".products[*].images[*].width", contains(800, 600)))
                .andExpect(jsonPath(joined + ".whatsapp", contains("+994501234567")));
        // Nothing was invented and no rule was skipped: it is not a real product.
        mvc.perform(get("/api/v1/stores/" + slug + "/products")).andExpect(jsonPath("$.content", hasSize(0)));

        long product = finish(seller, onlyDraft(seller, "PHOTO"));
        waiting(1);
        jdbc.update("UPDATE products SET status = 'APPROVED', published_at = now() WHERE id = ?", product);
        waiting(0);
    }

    @Test
    void thePreparedPhotosAndTheClipJoinTheProductBeforeTheStoresOwnPhoto() throws Exception {
        long id = pageWithVideo();
        Seller seller = claim(id);
        long product = finish(seller, onlyDraft(seller, "PHOTO"));

        List<Map<String, Object>> photos = photos(product);
        assertThat(photos).extracting(p -> p.get("width")).containsExactly(800, 600);
        assertThat(photos).extracting(p -> p.get("ai_generated")).containsExactly(true, false);
        assertThat(photos).extracting(p -> p.get("shared")).containsExactly(true, false);
        assertThat(jdbc.queryForMap("SELECT video_duration_ms, video_ai_generated FROM products WHERE id = ?", product))
                .containsEntry("video_duration_ms", 9_000).containsEntry("video_ai_generated", true);

        // A form that names only the photo it sent leaves the prepared one in front.
        mvc.perform(json(put("/api/v1/merchant/products/" + product + "/images/order"),
                "{\"imageIds\": [%s]}".formatted(photos.get(1).get("id"))).with(seller.token()))
                .andExpect(status().isOk());
        assertThat(photos(product)).extracting(p -> p.get("width")).containsExactly(800, 600);

        decide(seller.storeId(), "APPROVED");
        // The file is shared: the product gives it up, the page keeps it; without the page the product keeps the clip.
        List<String> files = storage.publicKeys("samples/" + id + "/");
        assertThat(files).hasSize(3);
        mvc.perform(delete("/api/v1/merchant/products/" + product + "/images/" + photos.get(0).get("id"))
                .with(seller.token())).andExpect(status().isNoContent());
        assertThat(storage.publicKeys("samples/" + id + "/")).isEqualTo(files);
        mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.publicKeys("samples/" + id + "/video/")).hasSize(1);
    }

    @Test
    void theStoresOwnPhotoTakesThePlaceOfTheDraftWithoutOne() throws Exception {
        upload(runImport(packageJson(false, "")
                .replace(", {\"sha256\": \"" + sha256(original) + "\", \"aiGenerated\": false}", "")));
        long id = sampleId();
        mvc.perform(json(put(ADMIN + "/" + id + "/status"), "{\"open\": true}").with(admin()))
                .andExpect(status().isOk());
        Seller seller = claim(id);
        int note = onlyDraft(seller, "TEXT");
        decide(seller.storeId(), "APPROVED");

        long photo = attachableDraft(seller, null);

        // Another store cannot take the product over with the number of the draft.
        Seller other = seller(SellerKind.PRECIOUS, true);
        mvc.perform(json(put("/api/v1/merchant/drafts/" + photo + "/text"),
                "{\"text\": \"Sep\", \"noteId\": %d}".formatted(note)).with(other.token()))
                .andExpect(status().isForbidden());

        mvc.perform(json(put("/api/v1/merchant/drafts/" + photo + "/text"),
                "{\"text\": \"Kulonlu sep\", \"noteId\": %d}".formatted(note)).with(seller.token()))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/v1/merchant/drafts/" + note).with(seller.token())).andExpect(status().isNoContent());
        waiting(1);
        assertThat(photos(finish(seller, photo))).extracting(p -> p.get("width")).containsExactly(800, 900);
        waiting(1);
    }

    @Test
    void aHiddenProductStaysHiddenAfterTheApprovalAndItsPhotosAreNotHandedOver() throws Exception {
        long id = pageWithVideo();
        showProduct(id, jdbc.queryForObject("SELECT id FROM sample_products WHERE sample_store_id = ?", Long.class, id),
                false);
        Seller seller = claim(id);
        decide(seller.storeId(), "APPROVED");
        waiting(0);
        long product = finish(seller, attachableDraft(seller, onlyDraft(seller, "TEXT")));
        assertThat(photos(product)).extracting(p -> p.get("width")).containsExactly(900);
        assertThat(jdbc.queryForObject("SELECT video_key FROM products WHERE id = ?", String.class, product)).isNull();
        waiting(0);
    }

    @Test
    void aProductTheAdminReturnsIsNotShownInItsPreparedVersion() throws Exception {
        Seller seller = claim(openPage());
        decide(seller.storeId(), "APPROVED");
        long product = finish(seller, onlyDraft(seller, "PHOTO"));
        waiting(1);
        jdbc.update("UPDATE products SET status = 'IN_REVIEW', submitted_at = now() WHERE id = ?", product);
        mvc.perform(json(post("/api/v1/admin/products/" + product + "/decision"),
                "{\"decision\": \"RETURN\", \"reason\": \"Şəkil məhsula uyğun deyil\"}").with(admin()))
                .andExpect(status().isOk());
        waiting(0);
    }

    /** #663: deleted in the cabinet, it does not come back in the version the admin prepared. */
    @Test
    void aProductTheStoreDeletesIsNotShownInItsPreparedVersion() throws Exception {
        Seller seller = claim(openPage());
        decide(seller.storeId(), "APPROVED");
        long product = finish(seller, onlyDraft(seller, "PHOTO"));
        waiting(1);
        mvc.perform(delete("/api/v1/merchant/products/" + product).with(seller.token()))
                .andExpect(status().isNoContent());
        waiting(0);
    }

    @Test
    void deletingThePageOfAStoreThatWasNeverApprovedDeletesThePreparedPhotosToo() throws Exception {
        long id = pageWithVideo();
        Seller seller = claim(id);
        long product = finish(seller, onlyDraft(seller, "PHOTO"));
        mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
        assertThat(storage.publicKeys("samples/" + id + "/")).isEmpty();
        assertThat(photos(product)).extracting(p -> p.get("shared")).containsExactly(false);
        assertThat(jdbc.queryForObject("SELECT video_key FROM products WHERE id = ?", String.class, product)).isNull();
    }

    @Test
    void aRefusedStoreLeavesThePageAndEverythingOnItToTheNextOne() throws Exception {
        long id = pageWithVideo();
        Seller stranger = claim(id);
        long theirs = finish(stranger, onlyDraft(stranger, "PHOTO"));
        assertThat(photos(theirs)).hasSize(2);

        decide(stranger.storeId(), "REJECTED");
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.products[0].images", hasSize(2)))
                .andExpect(jsonPath("$.products[0].video.durationMs").value(9_000));

        Seller owner = claim(id);
        mvc.perform(get(PUBLIC + "/" + slug)).andExpect(status().isOk());
        assertThat(photos(theirs)).extracting(p -> p.get("shared")).containsExactly(false);
        // The file of the first photo was used up, so the chat asks for one; the values are there.
        long own = finish(owner, attachableDraft(owner, onlyDraft(owner, "TEXT")));
        assertThat(photos(own)).extracting(p -> p.get("ai_generated")).containsExactly(true, false);
        decide(owner.storeId(), "APPROVED");
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk());
        waiting(1);
    }

    /** A photo the store sends, in place of its draft {@code note} without one. */
    private long attachableDraft(Seller seller, Integer note) throws Exception {
        byte[] own = png(900, 1200);
        String key = JsonPath.read(body(mvc.perform(json(post("/api/v1/merchant/drafts/uploads"),
                "{\"kind\": \"PHOTO\", \"contentType\": \"image/png\", \"sizeBytes\": %d}".formatted(own.length))
                .with(seller.token())).andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, own, "image/png");
        long photo = id(mvc.perform(json(post("/api/v1/merchant/drafts"),
                "{\"key\": \"%s\", \"kind\": \"PHOTO\"}".formatted(key)).with(seller.token()))
                .andExpect(status().isCreated()).andReturn());
        if (note != null) {
            mvc.perform(json(put("/api/v1/merchant/drafts/" + photo + "/text"),
                    "{\"text\": \"Kulonlu sep\", \"noteId\": %d}".formatted(note)).with(seller.token()))
                    .andExpect(status().isOk());
        }
        return photo;
    }

    @Test
    void approvingTheRefusedStoreAfterAllEndsTheLinkGivenToAnother() throws Exception {
        long id = openPage();
        long store = id(mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token(id)))
                .with(merchant(newMerchant()))).andExpect(status().isCreated()).andReturn());
        jdbc.update("UPDATE stores SET status = 'REJECTED', status_note = 'Başqa adam' WHERE id = ?", store);
        String token = token(id);
        mvc.perform(json(post("/api/v1/admin/stores/" + store + "/status"), "{\"status\": \"APPROVED\"}")
                .with(admin())).andExpect(status().isOk());
        mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(token)).with(merchant(newMerchant())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("sample.link_invalid"));
    }

    @Test
    void aRevokedReplacedOrExpiredLinkDoesNotWork() throws Exception {
        long id = openPage();
        String replaced = token(id);
        String expired = token(id);
        jdbc.update("UPDATE sample_stores SET link_expires_at = now() - interval '1 minute' WHERE id = ?", id);
        String[] dead = {replaced, expired, "nothing"};
        for (String token : dead) {
            mvc.perform(json(post(PUBLIC + "/invite"), "{\"token\": \"" + token + "\"}").with(from("203.0.113.63")))
                    .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("sample.link_invalid"));
        }
        String revoked = token(id);
        mvc.perform(delete(ADMIN + "/" + id + "/link").with(admin())).andExpect(status().isOk())
                .andExpect(jsonPath("$.linkExpiresAt").isEmpty());
        mvc.perform(json(post("/api/v1/merchant/stores"), claimJson(revoked)).with(merchant(newMerchant())))
                .andExpect(status().isConflict());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE details::text LIKE ?", Long.class,
                "%" + revoked + "%")).isZero();
    }

    @Test
    void aStoreByHandGetsItsAddressAndNobodyElseTakesIt() throws Exception {
        String name = "Əl ilə " + slug;
        MvcResult created = mvc.perform(json(post(ADMIN), """
                {"name": "%s", "instagram": "@el.ile", "whatsapp": "", "city": "Bakı", "address": "", "kind": "FASHION"}
                """.formatted(name)).with(admin())).andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("DRAFT")).andReturn();
        String address = JsonPath.read(body(created), "$.page.slug");
        mvc.perform(json(post("/api/v1/merchant/stores"), storeJson(name, SellerKind.PRECIOUS))
                .with(merchant(newMerchant()))).andExpect(status().isCreated())
                .andExpect(content().string(not(org.hamcrest.Matchers.containsString("\"" + address + "\""))));
        jdbc.update("DELETE FROM sample_stores WHERE slug = ?", address);
    }

    private long waitingFiles(long id) {
        return jdbc.queryForObject("SELECT count(*) FROM sample_file_deletions WHERE storage_key LIKE ?", Long.class,
                "samples/" + id + "/%");
    }

    /** #657: the storage does not answer while a page is deleted. */
    @Test
    void filesTheStorageDidNotDeleteAreTriedAgain() throws Exception {
        long id = pageWithVideo();
        assertThat(waitingFiles(id)).as("saved files wait for nothing").isZero();
        String files = "samples/" + id + "/";
        int all = storage.publicKeys(files).size();
        assertThat(all).isEqualTo(3);
        storage.failDeletes(true);
        try {
            mvc.perform(delete(ADMIN + "/" + id).with(admin())).andExpect(status().isNoContent());
            assertThat(cleanup.run().failed()).isGreaterThanOrEqualTo(all);
            assertThat(storage.publicKeys(files)).hasSize(all);
        } finally {
            storage.failDeletes(false);
        }

        assertThat(cleanup.run().files()).isGreaterThanOrEqualTo(all);

        assertThat(storage.publicKeys(files)).isEmpty();
        assertThat(waitingFiles(id)).isZero();
    }

    /** #657: of two files for one product the second one does not stay in the storage. */
    @Test
    void aSecondVideoOfAProductLeavesNoFile() throws Exception {
        long id = pageWithVideo();
        Long product = jdbc.queryForObject("SELECT id FROM sample_products WHERE sample_store_id = ?", Long.class, id);
        List<String> before = storage.publicKeys("samples/" + id + "/video/");
        byte[] second = TestVideos.mp4(8_000, 720, 900);
        attachVideo(product, second, sha256(second));
        assertThat(storage.publicKeys("samples/" + id + "/video/")).isEqualTo(before).hasSize(1);

        // Published, but the server stopped before it was saved: the job finds it once its hour is over.
        storage.failNextPublishAfterCopy(new IllegalStateException("stopped"));
        storage.failDeletes(true);
        try {
            attachVideo(product, second, sha256(second));
        } catch (Exception stopped) {
            assertThat(stopped).hasRootCauseMessage("stopped");
        } finally {
            storage.failDeletes(false);
        }
        assertThat(storage.publicKeys("samples/" + id + "/video/")).hasSize(2);
        jdbc.update("UPDATE sample_file_deletions SET not_before = now() - INTERVAL '1 minute'");
        cleanup.run();
        assertThat(storage.publicKeys("samples/" + id + "/video/")).isEqualTo(before);
    }

    /** #657: a page goes 90 days after its store has it for good; a waiting or refused store does not start the time. */
    @Test
    void aTakenOverPageIsDeletedAfterNinetyDays() throws Exception {
        long id = pageWithVideo();
        Seller seller = claim(id);
        long product = finish(seller, onlyDraft(seller, "PHOTO"));
        jdbc.update("UPDATE sample_stores SET claimed_at = now() - INTERVAL '200 days' WHERE id = ?", id);
        cleanup.run();
        assertThat(sampleId()).as("the store is not approved").isEqualTo(id);

        decide(seller.storeId(), "APPROVED");
        jdbc.update("UPDATE stores SET approved_at = now() - INTERVAL '89 days' WHERE id = ?", seller.storeId());
        cleanup.run();
        assertThat(sampleId()).as("89 days").isEqualTo(id);

        jdbc.update("UPDATE stores SET approved_at = now() - INTERVAL '91 days' WHERE id = ?", seller.storeId());
        cleanup.run();
        assertThat(sampleId()).as("the product was never published (#699)").isEqualTo(id);

        jdbc.update("UPDATE products SET published_at = now() WHERE id = ?", product);
        assertThat(cleanup.run().pages()).isOne();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM sample_stores WHERE id = ?", Long.class, id)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM product_images WHERE product_id = ?", Long.class, product))
                .as("the store keeps its photos, the prepared one too").isEqualTo(2);
        for (Map<String, Object> photo : jdbc.queryForList(
                "SELECT storage_key FROM product_images WHERE product_id = ?", product)) {
            assertThat(storage.contains((String) photo.get("storage_key"))).isTrue();
        }
    }

    /** #699: an unfinished draft keeps the page and its prepared photos; a draft the store deleted does not. */
    @Test
    void aPageWaitsForTheProductItsStoreHasNotFinished() throws Exception {
        long id = pageWithVideo();
        Seller seller = claim(id);
        decide(seller.storeId(), "APPROVED");
        jdbc.update("UPDATE sample_stores SET claimed_at = now() - INTERVAL '400 days' WHERE id = ?", id);
        jdbc.update("UPDATE stores SET approved_at = now() - INTERVAL '400 days' WHERE id = ?", seller.storeId());
        cleanup.run();
        assertThat(sampleId()).as("the draft waits").isEqualTo(id);
        waiting(1);

        jdbc.update("DELETE FROM product_drafts WHERE store_id = ?", seller.storeId());
        assertThat(cleanup.run().pages()).isOne();
    }

    /** #657: reading the pages again and again ends with 429; the limit is per address. */
    @Test
    void thePagesHaveARequestLimit() throws Exception {
        int limit = RateLimitPolicy.SAMPLE_PAGE_IP.defaultLimit();
        for (int i = 0; i < limit; i++) {
            mvc.perform(get(PUBLIC + "/no-such-page").with(from("198.51.100.57"))).andExpect(status().isNotFound());
        }
        mvc.perform(get(PUBLIC + "/no-such-page").with(from("198.51.100.57"))).andExpect(status().isTooManyRequests());
        mvc.perform(get(PUBLIC).with(from("198.51.100.57"))).andExpect(status().isTooManyRequests());
        mvc.perform(get(PUBLIC).with(from("198.51.100.58"))).andExpect(status().isOk());
    }
}
