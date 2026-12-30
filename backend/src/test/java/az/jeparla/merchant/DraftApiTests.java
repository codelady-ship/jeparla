package az.jeparla.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

/** Drafts from photos and catalog PDFs (#129, #109): private files, own store only, PDF deleted after reading. */
@AuthIntegrationTest
class DraftApiTests extends MerchantApiTestBase {

    private static final String DRAFTS = "/api/v1/merchant/drafts";

    private String presign(Seller seller, String kind, String type, long size) throws Exception {
        MvcResult result = mvc.perform(json(post(DRAFTS + "/uploads"),
                        "{\"kind\": \"%s\", \"contentType\": \"%s\", \"sizeBytes\": %d}".formatted(kind, type, size))
                        .with(seller.token()))
                .andExpect(status().isOk()).andReturn();
        return JsonPath.read(body(result), "$.key");
    }

    @Test
    void aCameraPhotoBecomesAPrivateDraftOfTheOwnStoreOnly() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        Seller other = seller(SellerKind.PRECIOUS, false);
        byte[] png = png(900, 1200);
        String key = presign(seller, "CAMERA", "image/png", png.length);
        assertThat(key).startsWith("drafts/" + seller.storeId() + "/");
        storage.put(key, png, "image/png");

        // Another seller cannot claim the upload.
        mvc.perform(json(post(DRAFTS), "{\"key\": \"%s\", \"kind\": \"CAMERA\"}".formatted(key)).with(other.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.image_key"));
        MvcResult created = mvc.perform(json(post(DRAFTS), "{\"key\": \"%s\", \"kind\": \"CAMERA\"}".formatted(key))
                        .with(seller.token()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.source").value("CAMERA"))
                .andExpect(jsonPath("$.width").value(900))
                .andReturn();
        int id = JsonPath.read(body(created), "$.id");
        assertThat(storage.isPrivate(key)).isTrue();
        assertThat(storage.contains(key)).isFalse();

        mvc.perform(get(DRAFTS).with(other.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(delete(DRAFTS + "/" + id).with(other.token())).andExpect(status().isForbidden());
        mvc.perform(delete(DRAFTS + "/" + id).with(seller.token())).andExpect(status().isNoContent());
        assertThat(storage.isPrivate(key)).isFalse();
    }

    @Test
    void whatTheSellerWroteStaysWithTheOwnPhoto() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        Seller other = seller(SellerKind.PRECIOUS, false);
        byte[] png = png(900, 1200);
        String key = presign(seller, "PHOTO", "image/png", png.length);
        storage.put(key, png, "image/png");
        MvcResult created = mvc.perform(json(post(DRAFTS), "{\"key\": \"%s\", \"kind\": \"PHOTO\"}".formatted(key))
                .with(seller.token())).andExpect(status().isCreated()).andReturn();
        String path = DRAFTS + "/" + (int) JsonPath.read(body(created), "$.id") + "/text";
        String text = "{\"text\": \"Leyla üzük\\nQızıl 585\\nÇəki: 3.2 q\\nQiymət: 450 AZN\"}";

        mvc.perform(json(put(path), text).with(other.token())).andExpect(status().isForbidden());
        mvc.perform(json(put(path), text)).andExpect(status().isUnauthorized());
        mvc.perform(json(put(path), text).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.suggestedName").value("Leyla üzük"))
                .andExpect(jsonPath("$.suggestedPrice").value("450.00"))
                .andExpect(jsonPath("$.suggestedWeight").value("3.200"));
        mvc.perform(get(DRAFTS).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].source").value("PHOTO"))
                .andExpect(jsonPath("$[0].pageText").value("Leyla üzük\nQızıl 585\nÇəki: 3.2 q\nQiymət: 450 AZN"));

        // A blank text clears what was kept; a longer one than the limit is refused.
        mvc.perform(json(put(path), "{\"text\": \" \"}").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.suggestedName").isEmpty());
        mvc.perform(json(put(path), "{\"text\": \"" + "a".repeat(4001) + "\"}").with(seller.token()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void textsOfOneAccountAreLimited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        Seller other = seller(SellerKind.PRECIOUS, false);
        String missing = DRAFTS + "/999999999/text";
        String text = "{\"text\": \"Leyla\"}";
        for (int i = 0; i < RateLimitPolicy.DRAFT_TEXT_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(json(put(missing), text).with(seller.token())).andExpect(status().isNotFound());
        }
        mvc.perform(json(put(missing), text).with(seller.token()))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(json(put(missing), text).with(other.token())).andExpect(status().isNotFound());
    }

    @Test
    void aCatalogPdfGivesOneDraftPerPhotoWithSuggestions() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        byte[] pdf = CatalogPdfTests.catalog(2);
        String key = presign(seller, "PDF", "application/pdf", pdf.length);
        storage.put(key, pdf, "application/pdf");

        mvc.perform(json(post(DRAFTS + "/pdf"), "{\"key\": \"%s\"}".formatted(key)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.limited").value(false))
                .andExpect(jsonPath("$.skippedPages").value(0))
                .andExpect(jsonPath("$.drafts.length()").value(2))
                .andExpect(jsonPath("$.drafts[0].pdfPage").value(1))
                .andExpect(jsonPath("$.drafts[0].suggestedName").value("Lale ring"))
                .andExpect(jsonPath("$.drafts[0].suggestedPrice").value("1250.50"))
                .andExpect(jsonPath("$.drafts[0].suggestedWeight").value("4.200"))
                .andExpect(jsonPath("$.drafts[0].pageText").value("Lale ring\n4,20 gr\n1 250,50 AZN"));
        assertThat(storage.isStaged(key)).isFalse();
        assertThat(jdbc.queryForObject("SELECT suggested_price::text FROM product_drafts WHERE store_id = ?"
                + " AND pdf_page = 1", String.class, seller.storeId())).isEqualTo("1250.50");

        String notPdf = presign(seller, "PDF", "application/pdf", 10);
        storage.put(notPdf, "hello word".getBytes(), "application/pdf");
        mvc.perform(json(post(DRAFTS + "/pdf"), "{\"key\": \"%s\"}".formatted(notPdf)).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.pdf_invalid"));
        mvc.perform(json(post(DRAFTS + "/uploads"),
                        "{\"kind\": \"PDF\", \"contentType\": \"application/pdf\", \"sizeBytes\": 30000000}")
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.pdf_size"));
        mvc.perform(get(DRAFTS).with(buyer(newBuyer()))).andExpect(status().isForbidden());
    }

    @Test
    void aTwentyPageCatalogBecomesTwentyPrivateDraftsAndNoProduct() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        byte[] pdf = CatalogPdfTests.twentyPageCatalog();
        String key = presign(seller, "PDF", "application/pdf", pdf.length);
        storage.put(key, pdf, "application/pdf");

        mvc.perform(json(post(DRAFTS + "/pdf"), "{\"key\": \"%s\"}".formatted(key)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.limited").value(false))
                .andExpect(jsonPath("$.drafts.length()").value(20))
                .andExpect(jsonPath("$.drafts[19].pdfPage").value(20))
                .andExpect(jsonPath("$.drafts[19].suggestedName").value("Ring model 20"));
        assertThat(storage.isStaged(key)).isFalse();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM product_drafts WHERE store_id = ?", Integer.class,
                seller.storeId())).isEqualTo(20);
        // Suggestions are never published: no product exists until the seller confirms one in the form.
        assertThat(jdbc.queryForObject("SELECT count(*) FROM products WHERE store_id = ?", Integer.class,
                seller.storeId())).isZero();
    }

    @Test
    void theDailyDraftLimitIsPerStore() throws Exception {
        Seller full = seller(SellerKind.PRECIOUS, false);
        Seller other = seller(SellerKind.PRECIOUS, false);
        jdbc.update("""
                INSERT INTO product_drafts (store_id, source, image_key, content_type, width, height, created_at)
                SELECT ?, 'PHOTO', 'drafts/' || ? || '/' || gen_random_uuid() || '.jpg', 'image/jpeg', 900, 900, now()
                FROM generate_series(1, ?)
                """, full.storeId(), full.storeId(), MerchantDraftService.DAILY_DRAFTS);

        mvc.perform(json(post(DRAFTS + "/uploads"),
                        "{\"kind\": \"CAMERA\", \"contentType\": \"image/jpeg\", \"sizeBytes\": 1000}")
                        .with(full.token()))
                .andExpect(status().isTooManyRequests());
        presign(other, "CAMERA", "image/jpeg", 1000);
    }
}
