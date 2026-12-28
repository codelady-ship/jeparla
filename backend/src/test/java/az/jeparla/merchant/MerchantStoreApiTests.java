package az.jeparla.merchant;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import java.util.List;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;

/** The seller's store through the merchant API (#39): application, profile, dashboard, roles. */
@AuthIntegrationTest
class MerchantStoreApiTests extends MerchantApiTestBase {

    private static final String STORES = "/api/v1/merchant/stores";

    @Test
    void aMerchantAppliesOnceAndSeesItsPendingStore() throws Exception {
        long userId = newMerchant();
        mvc.perform(get("/api/v1/merchant/store").with(merchant(userId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("merchant.no_store"));

        mvc.perform(json(post(STORES), storeJson("Ayzər Zərgər", SellerKind.PRECIOUS)).with(merchant(userId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.sellerStatus").value("PENDING"))
                .andExpect(jsonPath("$.sellerKind").value("PRECIOUS"))
                .andExpect(jsonPath("$.whatsapp").value("+994501234567"))
                .andExpect(jsonPath("$.slug").value(Matchers.startsWith("ayzer-zerger")));

        mvc.perform(get("/api/v1/merchant/store").with(merchant(userId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ayzər Zərgər"));

        mvc.perform(json(post(STORES), storeJson("İkinci", SellerKind.PRECIOUS)).with(merchant(userId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.store_exists"));
        Integer audits = jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE action = 'STORE_CREATED' AND actor_id = ?", Integer.class, userId);
        assertThat(audits).isEqualTo(1);
    }

    @Test
    void aRepeatedIdempotencyKeyReturnsTheSameStore() throws Exception {
        long userId = newMerchant();
        String key = UUID.randomUUID().toString();
        long first = id(mvc.perform(json(post(STORES), storeJson("Şəki İpək", SellerKind.FASHION))
                .header("Idempotency-Key", key).with(merchant(userId))).andExpect(status().isCreated()).andReturn());
        mvc.perform(json(post(STORES), storeJson("Şəki İpək", SellerKind.FASHION))
                        .header("Idempotency-Key", key).with(merchant(userId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(first))
                .andExpect(jsonPath("$.sellerKind").value("FASHION"))
                .andExpect(jsonPath("$.documentsStatus").value("NONE"));
        mvc.perform(json(post(STORES), storeJson("Şəki İpək", SellerKind.FASHION))
                        .header("Idempotency-Key", UUID.randomUUID().toString()).with(merchant(userId)))
                .andExpect(status().isConflict());
        mvc.perform(json(post(STORES), storeJson("Şəki İpək", SellerKind.FASHION))
                        .header("Idempotency-Key", "not-a-uuid").with(merchant(newMerchant())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.idempotency_key"));
    }

    @Test
    void invalidApplicationsAreRejectedWithTheField() throws Exception {
        long userId = newMerchant();
        String badTaxId = storeJson("Ayzər", SellerKind.PRECIOUS).replace("1234567802", "12345");
        mvc.perform(json(post(STORES), badTaxId).with(merchant(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", Matchers.contains("taxId")));
        String badPhone = storeJson("Ayzər", SellerKind.PRECIOUS).replace("050 123 45 67", "12");
        mvc.perform(json(post(STORES), badPhone).with(merchant(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", Matchers.contains("whatsapp")));
        String noKind = storeJson("Ayzər", SellerKind.PRECIOUS).replace(", \"sellerKind\": \"PRECIOUS\"", "");
        mvc.perform(json(post(STORES), noKind).with(merchant(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", Matchers.contains("sellerKind")));
        mvc.perform(get("/api/v1/merchant/store").with(merchant(userId))).andExpect(status().isNotFound());
    }

    @Test
    void onlyABijouterieStoreMayApplyWithoutATaxId() throws Exception {
        for (SellerKind kind : new SellerKind[] {SellerKind.PRECIOUS, SellerKind.MIXED}) {
            long userId = newMerchant();
            mvc.perform(json(post(STORES), storeJson("Ayzər", kind).replace("1234567802", "")).with(merchant(userId)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("merchant.tax_id_required"));
            mvc.perform(get("/api/v1/merchant/store").with(merchant(userId))).andExpect(status().isNotFound());
        }

        long userId = newMerchant();
        String noTaxId = storeJson("Muncuq Evi", SellerKind.FASHION).replace(", \"taxId\": \"1234567802\"", "");
        mvc.perform(json(post(STORES), noTaxId).with(merchant(userId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sellerKind").value("FASHION"))
                .andExpect(jsonPath("$.taxId").doesNotExist());
        String blankTaxId = storeJson("Əl İşi", SellerKind.FASHION).replace("1234567802", "");
        mvc.perform(json(post(STORES), blankTaxId).with(merchant(newMerchant())))
                .andExpect(status().isCreated());
        // A wrong VOEN is still wrong, also for bijouterie.
        String badTaxId = storeJson("Əl İşi", SellerKind.FASHION).replace("1234567802", "12345");
        mvc.perform(json(post(STORES), badTaxId).with(merchant(newMerchant())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", Matchers.contains("taxId")));

        // Without a VOEN the store cannot turn itself into a precious-metal seller.
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Muncuq Evi", SellerKind.MIXED))
                        .with(merchant(userId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.tax_id_required"));
        // Nor say that it makes gold jewelry to order (#464).
        String makes = profileJson("Muncuq Evi", SellerKind.FASHION).replace("\"sellerKind\"",
                "\"jewelerServices\": {\"makes\": [\"GOLD\"]}, \"sellerKind\"");
        mvc.perform(json(put("/api/v1/merchant/store"), makes).with(merchant(userId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.makes_tax_id"));
        assertThat(jdbc.queryForObject("SELECT tax_id FROM stores WHERE owner_id = ?",
                String.class, userId)).isNull();
    }

    private static String withTaxId(SellerKind kind, String taxId) {
        return profileJson("Muncuq Evi", kind).replace("\"sellerKind\"", "\"taxId\": \"" + taxId + "\", \"sellerKind\"");
    }

    @Test
    void anApplicationNeedsARealTaxIdOfItsLegalForm() throws Exception {
        long userId = newMerchant();
        String madeUp = storeJson("Ayzər", SellerKind.PRECIOUS).replace("1234567802", "1234567890");
        mvc.perform(json(post(STORES), madeUp).with(merchant(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.tax_id_invalid"));
        // A company's number from a sole trader.
        String company = storeJson("Ayzər", SellerKind.PRECIOUS).replace("1234567802", "1234567801");
        mvc.perform(json(post(STORES), company).with(merchant(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.tax_id_legal_type"));
        mvc.perform(get("/api/v1/merchant/store").with(merchant(userId))).andExpect(status().isNotFound());
    }

    /** #469: the seller adds, changes and removes the VOEN; a number that cannot exist is refused. */
    @Test
    void theSellerAddsAndChangesTheTaxId() throws Exception {
        long userId = newMerchant();
        mvc.perform(json(post(STORES), storeJson("Muncuq Evi", SellerKind.FASHION).replace("1234567802", ""))
                .with(merchant(userId))).andExpect(status().isCreated());
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.FASHION, "1234567890"))
                        .with(merchant(userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.tax_id_invalid"));
        // The number and the switch to precious jewelry in one request; the legal form follows the number.
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.MIXED, "1234567801"))
                        .with(merchant(userId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.taxId").value("1234567801"))
                .andExpect(jsonPath("$.legalType").value("COMPANY"))
                .andExpect(jsonPath("$.sellerKind").value("MIXED"));
        assertThat(jdbc.queryForObject("SELECT tax_id_changed_at IS NOT NULL FROM stores WHERE owner_id = ?",
                Boolean.class, userId)).isTrue();
        assertThat(jdbc.queryForObject("SELECT a.details->>'to' FROM audit_logs a JOIN stores s"
                + " ON s.id::text = a.target_id AND a.target_type = 'STORE' WHERE s.owner_id = ?"
                + " AND a.action = 'STORE_TAX_ID_CHANGED'", String.class, userId)).isEqualTo("1234567801");

        // A precious-metal seller cannot drop it, a bijouterie seller can.
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.MIXED, "")).with(merchant(userId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.tax_id_required"));
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.FASHION, "")).with(merchant(userId)))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT tax_id FROM stores WHERE owner_id = ?", String.class, userId)).isNull();
    }

    /** #478: a changed VOEN waits for an admin, who confirms the number they looked up. */
    @Test
    void anAdminConfirmsTheChangedTaxId() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        String path = "/api/v1/admin/stores/" + seller.storeId();
        long adminId = newBuyer();
        var admin = jwt().jwt(token -> token.subject(String.valueOf(adminId)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
        mvc.perform(get(path).with(admin)).andExpect(jsonPath("$.taxIdNeedsCheck").value(false));
        for (String number : List.of("1234567801", "1505596661")) {
            mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.PRECIOUS, number))
                    .with(seller.token())).andExpect(status().isOk());
        }
        // Two changes: the admin still compares with the number of the application.
        mvc.perform(get(path).with(admin)).andExpect(jsonPath("$.taxIdNeedsCheck").value(true))
                .andExpect(jsonPath("$.taxIdBefore").value("1234567802"));
        mvc.perform(get("/api/v1/admin/stores/tax-id-checks?size=100").with(admin)).andExpect(status().isOk())
                .andExpect(jsonPath("$.content[*].id", Matchers.hasItem((int) seller.storeId())));
        mvc.perform(get("/api/v1/admin/stores/tax-id-checks").with(seller.token())).andExpect(status().isForbidden());

        String confirm = "{\"taxId\": \"%s\"}";
        mvc.perform(json(post(path + "/tax-id-check"), confirm.formatted("1505596661")).with(seller.token()))
                .andExpect(status().isForbidden());
        // The number the admin looked up is no longer the store's.
        mvc.perform(json(post(path + "/tax-id-check"), confirm.formatted("1234567801")).with(admin))
                .andExpect(status().isConflict());
        for (int i = 0; i < 2; i++) {
            mvc.perform(json(post(path + "/tax-id-check"), confirm.formatted("1505596661")).with(admin))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.taxIdNeedsCheck").value(false));
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'STORE_TAX_ID_CONFIRMED'"
                + " AND target_id = ?", Integer.class, String.valueOf(seller.storeId()))).isOne();
        mvc.perform(get("/api/v1/admin/stores/tax-id-checks?size=100").with(admin))
                .andExpect(jsonPath("$.content[*].id", Matchers.not(Matchers.hasItem((int) seller.storeId()))));

        // The next change opens the check again.
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.PRECIOUS, "1234567802"))
                .with(seller.token())).andExpect(status().isOk());
        mvc.perform(get(path).with(admin)).andExpect(jsonPath("$.taxIdNeedsCheck").value(true))
                .andExpect(jsonPath("$.taxIdBefore").value("1505596661"));
    }

    @Test
    void aNewTaxIdSendsApprovedDocumentsBackToReview() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        jdbc.update("""
                INSERT INTO verification_documents (store_id, check_kind, kind, storage_key, file_name, content_type,
                                                    size_bytes, status, reviewed_at)
                VALUES (?, 'DOCUMENTS', 'TAX_ID', ?, 'voen.pdf', 'application/pdf', 1000, 'VERIFIED', now())
                """, seller.storeId(), "documents/t/" + UUID.randomUUID() + ".pdf");
        jdbc.update("UPDATE stores SET documents_status = 'VERIFIED' WHERE id = ?", seller.storeId());

        // The same number again changes nothing.
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.PRECIOUS, "1234567802"))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentsStatus").value("VERIFIED"));
        mvc.perform(json(put("/api/v1/merchant/store"), withTaxId(SellerKind.PRECIOUS, "1234567801"))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentsStatus").value("PENDING"));
        assertThat(jdbc.queryForObject("SELECT status FROM verification_documents WHERE store_id = ?", String.class,
                seller.storeId())).isEqualTo("PENDING");
        assertThat(jdbc.queryForObject("SELECT documents_status FROM stores WHERE id = ?", String.class,
                seller.storeId())).isEqualTo("PENDING");
    }

    @Test
    void onlyMerchantsReachTheMerchantApi() throws Exception {
        mvc.perform(json(post(STORES), storeJson("Ayzər", SellerKind.PRECIOUS)))
                .andExpect(status().isUnauthorized());
        long buyerId = newBuyer();
        mvc.perform(json(post(STORES), storeJson("Ayzər", SellerKind.PRECIOUS)).with(buyer(buyerId)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("auth.forbidden"));
        mvc.perform(get("/api/v1/merchant/dashboard").with(buyer(buyerId))).andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/merchant/products").with(buyer(buyerId))).andExpect(status().isForbidden());
    }

    @Test
    void theClosedGuideStaysClosedForTheStoreNotTheBrowser() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        mvc.perform(get("/api/v1/merchant/store").with(seller.token()))
                .andExpect(jsonPath("$.guideDismissed").value(false));
        mvc.perform(post("/api/v1/merchant/store/guide-dismissal").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.guideDismissed").value(true));
        // A repeat keeps the first time.
        var first = jdbc.queryForObject("SELECT guide_dismissed_at FROM stores WHERE id = ?",
                java.sql.Timestamp.class, seller.storeId());
        mvc.perform(post("/api/v1/merchant/store/guide-dismissal").with(seller.token()))
                .andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT guide_dismissed_at FROM stores WHERE id = ?",
                java.sql.Timestamp.class, seller.storeId())).isEqualTo(first);
        mvc.perform(get("/api/v1/merchant/store").with(seller.token()))
                .andExpect(jsonPath("$.guideDismissed").value(true));
    }

    @Test
    void theAnswerAboutSharingVideosIsKeptForTheAdmin() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String path = "/api/v1/merchant/store/video-sharing";
        mvc.perform(get("/api/v1/merchant/store").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.videoSharing").doesNotExist());
        mvc.perform(json(put(path), "{\"answer\": \"TOLD\"}").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.videoSharing").value("TOLD"));
        mvc.perform(json(put(path), "{\"answer\": \"DECLINED\"}").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.videoSharing").value("DECLINED"));
        var at = jdbc.queryForObject("SELECT video_sharing_at FROM stores WHERE id = ?",
                java.sql.Timestamp.class, seller.storeId());
        // The same answer again keeps its time and is not audited twice.
        mvc.perform(json(put(path), "{\"answer\": \"DECLINED\"}").with(seller.token())).andExpect(status().isOk());
        assertThat(jdbc.queryForObject("SELECT video_sharing_at FROM stores WHERE id = ?",
                java.sql.Timestamp.class, seller.storeId())).isEqualTo(at);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'VIDEO_SHARING_ANSWERED'"
                + " AND target_id = ?", Long.class, String.valueOf(seller.storeId()))).isEqualTo(2);

        // A page that only reports the notice as shown never undoes a refusal given elsewhere.
        mvc.perform(json(put(path), "{\"answer\": \"TOLD\", \"onlyIfUnanswered\": true}").with(seller.token()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.videoSharing").value("DECLINED"));
        mvc.perform(json(put(path), "{\"answer\": \"TOLD\"}").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.videoSharing").value("TOLD"));

        mvc.perform(json(put(path), "{\"answer\": \"MAYBE\"}").with(seller.token())).andExpect(status().isBadRequest());
        mvc.perform(json(put(path), "{}").with(seller.token())).andExpect(status().isBadRequest());
        mvc.perform(json(put(path), "{\"answer\": \"TOLD\"}")).andExpect(status().isUnauthorized());
        mvc.perform(json(put(path), "{\"answer\": \"TOLD\"}").with(buyer(newBuyer())))
                .andExpect(status().isForbidden());
    }

    @Test
    void theProfileChangesButNotTheLegalData() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Yeni Ad", SellerKind.MIXED)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Yeni Ad"))
                .andExpect(jsonPath("$.sellerKind").value("MIXED"))
                .andExpect(jsonPath("$.taxId").value("1234567802"))
                .andExpect(jsonPath("$.social").value("https://instagram.com/test"));
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Y", SellerKind.MIXED)).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", Matchers.contains("name")));
    }

    @Test
    void aProfileChangeSentDuringABlockDoesNotUndoIt() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);

        // The block is written but not committed: the profile request still reads an APPROVED store, then waits.
        CompletableFuture<Integer> update = tx.execute(status -> {
            jdbc.update("UPDATE stores SET status = 'BLOCKED', status_note = 'test' WHERE id = ?", seller.storeId());
            CompletableFuture<Integer> request = CompletableFuture.supplyAsync(() -> {
                try {
                    return mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Yeni Ad", SellerKind.PRECIOUS))
                            .with(seller.token())).andReturn().getResponse().getStatus();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            awaitOneWaiting();
            return request;
        });

        assertThat(update.get(30, TimeUnit.SECONDS)).isEqualTo(200);
        assertThat(jdbc.queryForMap("SELECT name, status, status_note FROM stores WHERE id = ?", seller.storeId()))
                .containsEntry("name", "Yeni Ad").containsEntry("status", "BLOCKED")
                .containsEntry("status_note", "test");
    }

    /** Waits until a database session waits for a lock. */
    private void awaitOneWaiting() {
        for (int i = 0; i < 200; i++) {
            Long waiting = jdbc.queryForObject(
                    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Long.class);
            if (waiting != null && waiting > 0) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
        throw new AssertionError("no session waits for a lock");
    }

    @Test
    void theRegisteredNameShowsTheSellerIdentityOnTheStorePage() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        jdbc.update("UPDATE stores SET status = 'APPROVED', approved_at = now() WHERE id = ?", seller.storeId());
        String slug = jdbc.queryForObject("SELECT slug FROM stores WHERE id = ?", String.class, seller.storeId());
        // Not provided: the page shows no identity (ET 5.3, #249).
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.seller").doesNotExist());

        String named = profileJson("Test Zərgər", SellerKind.PRECIOUS).replace("\"sellerKind\"",
                "\"legalName\": \" Test Zərgər MMC \", \"sellerKind\"");
        mvc.perform(json(put("/api/v1/merchant/store"), named).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.legalName").value("Test Zərgər MMC"));
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.seller.legalName").value("Test Zərgər MMC"))
                .andExpect(jsonPath("$.seller.legalType").isString())
                .andExpect(jsonPath("$.seller.taxId").value(Matchers.matchesPattern("\\d{10}")));

        // Absent keeps it, empty clears it, one character is refused.
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.PRECIOUS))
                .with(seller.token())).andExpect(jsonPath("$.legalName").value("Test Zərgər MMC"));
        mvc.perform(json(put("/api/v1/merchant/store"), named.replace(" Test Zərgər MMC ", "X"))
                .with(seller.token())).andExpect(status().isBadRequest());
        mvc.perform(json(put("/api/v1/merchant/store"), named.replace(" Test Zərgər MMC ", ""))
                .with(seller.token())).andExpect(status().isOk()).andExpect(jsonPath("$.legalName").value(""));
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(jsonPath("$.seller").doesNotExist());
    }

    @Test
    void theOwnerSetsTheStoreServicesAndReturnTerms() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String body = profileJson("Test Zərgər", SellerKind.PRECIOUS).replace("\"sellerKind\"",
                "\"services\": [\"ENGRAVING\", \"RESIZE\"], \"returnPolicy\": \" 14 gün ərzində \", \"sellerKind\"");
        mvc.perform(json(put("/api/v1/merchant/store"), body).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", Matchers.contains("RESIZE", "ENGRAVING")))
                .andExpect(jsonPath("$.returnPolicy").value("14 gün ərzində"));
        // Absent keeps them (#174).
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.PRECIOUS))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.services", Matchers.contains("RESIZE", "ENGRAVING")));
    }

    /** #474: the store's other addresses, each with a number that can be called. */
    @Test
    void theOwnerListsTheBranches() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        String slug = slugOf(seller);
        String plain = profileJson("Test Zərgər", SellerKind.PRECIOUS);
        String two = plain.replace("\"sellerKind\"", """
                "contactName": " Aysel ", "branches": [
                {"name": "Gənclik", "city": "Bakı", "address": "Fətəli Xan Xoyski 19", "contactName": " Murad ",
                 "phone": "050 123 45 67", "hasWhatsapp": true},
                {"name": "", "city": "Gəncə", "address": "Nizami küçəsi 12", "contactName": "",
                 "phone": "+994551234567", "hasWhatsapp": false}], "sellerKind\"""");
        mvc.perform(json(put("/api/v1/merchant/store"), two)).andExpect(status().isUnauthorized());
        mvc.perform(json(put("/api/v1/merchant/store"), two).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.contactName").value("Aysel"))
                .andExpect(jsonPath("$.branches.length()").value(2))
                .andExpect(jsonPath("$.branches[1].name").value(""));
        // Absent keeps them.
        mvc.perform(json(put("/api/v1/merchant/store"), plain).with(seller.token())).andExpect(status().isOk());
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.contactName").value("Aysel"))
                .andExpect(jsonPath("$.branches[0].contactName").value("Murad"))
                .andExpect(jsonPath("$.branches[0].phone").value("+994501234567"))
                .andExpect(jsonPath("$.branches[0].hasWhatsapp").value(true))
                .andExpect(jsonPath("$.branches[1].city").value("Gəncə"))
                .andExpect(jsonPath("$.branches[1].name").value(Matchers.nullValue()));
        // Only the seller's own store changes.
        mvc.perform(get("/api/v1/stores/" + slugOf(other))).andExpect(jsonPath("$.branches").doesNotExist());

        mvc.perform(json(put("/api/v1/merchant/store"), two.replace("050 123 45 67", "012 345 67 89"))
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("branches[0].phone"));
        mvc.perform(json(put("/api/v1/merchant/store"), two.replace("050 123 45 67", "")).with(seller.token()))
                .andExpect(status().isBadRequest());

        String none = plain.replace("\"sellerKind\"", "\"contactName\": \"\", \"branches\": [], \"sellerKind\"");
        mvc.perform(json(put("/api/v1/merchant/store"), none).with(seller.token())).andExpect(status().isOk());
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(jsonPath("$.branches").doesNotExist())
                .andExpect(jsonPath("$.contactName").doesNotExist());
    }

    /** Two saves at once: the list that stays has no gap, with which the store could not be read any more. */
    @Test
    void branchesSavedWhileTheListGetsShorterKeepNoGap() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        mvc.perform(json(put("/api/v1/merchant/store"), withBranches("Test Zərgər", 3)).with(seller.token()))
                .andExpect(status().isOk());

        // Another save leaves one branch, not committed yet: this one, without a tax ID, adds a fourth meanwhile.
        CompletableFuture<Integer> longer = tx.execute(status -> {
            jdbc.update("UPDATE stores SET updated_at = now() WHERE id = ?", seller.storeId());
            jdbc.update("DELETE FROM store_branches WHERE store_id = ? AND position > 0", seller.storeId());
            CompletableFuture<Integer> request = CompletableFuture.supplyAsync(() -> {
                try {
                    return mvc.perform(json(put("/api/v1/merchant/store"), withBranches("Yeni Ad", 4))
                            .with(seller.token())).andReturn().getResponse().getStatus();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            awaitOneWaiting();
            return request;
        });

        assertThat(longer.get(30, TimeUnit.SECONDS)).isEqualTo(200);
        assertThat(jdbc.queryForList("SELECT position FROM store_branches WHERE store_id = ? ORDER BY position",
                Integer.class, seller.storeId())).containsExactly(0, 1, 2, 3);
        mvc.perform(get("/api/v1/stores/" + slugOf(seller))).andExpect(status().isOk())
                .andExpect(jsonPath("$.branches.length()").value(4));
    }

    private static String withBranches(String name, int count) {
        String branches = IntStream.rangeClosed(1, count).mapToObj(n -> """
                {"name": "Filial %d", "city": "Bakı", "address": "Nümunə küçəsi %d", "phone": "+994500000021",
                 "hasWhatsapp": true}""".formatted(n, n)).collect(Collectors.joining(","));
        return profileJson(name, SellerKind.PRECIOUS).replace("\"sellerKind\"",
                "\"branches\": [" + branches + "], \"sellerKind\"");
    }

    @Test
    void theOwnerSaysWhatTheStoreBuysAndRepairs() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        String slug = slugOf(seller);
        String otherSlug = slugOf(other);
        String plain = profileJson("Test Zərgər", SellerKind.PRECIOUS);
        String declared = plain.replace("\"sellerKind\"", """
                "jewelerServices": {"buys": ["GOLD"], "repairs": ["DIAMOND", "GOLD"], "makes": ["GOLD"],
                "contactName": " Usta Elçin ", "contactPhone": "050 123 45 67"}, "sellerKind\"""");
        mvc.perform(json(put("/api/v1/merchant/store"), declared)).andExpect(status().isUnauthorized());
        mvc.perform(json(put("/api/v1/merchant/store"), declared).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jewelerServices.repairs", Matchers.contains("GOLD", "DIAMOND")))
                .andExpect(jsonPath("$.jewelerServices.contactPhone").value("+994501234567"));
        // Absent keeps them.
        mvc.perform(json(put("/api/v1/merchant/store"), plain).with(seller.token())).andExpect(status().isOk());
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.jewelerServices.buys", Matchers.contains("GOLD")))
                .andExpect(jsonPath("$.jewelerServices.makes", Matchers.contains("GOLD")))
                .andExpect(jsonPath("$.jewelerServices.repairContact.name").value("Usta Elçin"))
                .andExpect(jsonPath("$.jewelerServices.repairContact.phone").value("+994501234567"));
        // Only the seller's own store changes.
        mvc.perform(get("/api/v1/stores/" + otherSlug)).andExpect(jsonPath("$.jewelerServices").doesNotExist());

        mvc.perform(json(put("/api/v1/merchant/store"), declared.replace("050 123 45 67", "012 345 67 89"))
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("jewelerServices.contactPhone"));

        // Without a number of its own the repair contact is the store's WhatsApp number.
        mvc.perform(json(put("/api/v1/merchant/store"), declared.replace("050 123 45 67", ""))
                .with(seller.token())).andExpect(status().isOk());
        mvc.perform(get("/api/v1/stores/" + slug))
                .andExpect(jsonPath("$.jewelerServices.repairContact.phone").value("+994557654321"));
    }

    @Test
    void theStoreDeclaresWhetherItMakesToOrder() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String declared = profileJson("Test Zərgər", SellerKind.PRECIOUS).replace("\"sellerKind\"",
                "\"madeToOrder\": {\"offered\": true, \"days\": 10}, \"sellerKind\"");
        mvc.perform(json(put("/api/v1/merchant/store"), declared).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.madeToOrder.offered").value(true))
                .andExpect(jsonPath("$.madeToOrder.days").value(10));
        // Absent keeps the saved answer (#108).
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.PRECIOUS))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.madeToOrder.days").value(10));
        mvc.perform(json(put("/api/v1/merchant/store"), declared.replace("\"days\": 10", "\"days\": 400"))
                        .with(seller.token()))
                .andExpect(status().isBadRequest());
        mvc.perform(json(put("/api/v1/merchant/store"), declared.replace("\"offered\": true", "\"offered\": null"))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.madeToOrder").value(Matchers.nullValue()));
    }

    @Test
    void theLaborAndMarkupSplitIsKeptUntilTheSellerChangesIt() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String split = profileJson("Test Zərgər", SellerKind.PRECIOUS).replace("\"sellerKind\"",
                "\"splitLaborMarkup\": true, \"sellerKind\"");
        mvc.perform(json(put("/api/v1/merchant/store"), split).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.splitLaborMarkup").value(true));
        // Absent keeps the saved choice (#104).
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.PRECIOUS))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.splitLaborMarkup").value(true));
    }

    @Test
    void theSellerKindCannotDropWhatTheStoreSells() throws Exception {
        Seller seller = seller(SellerKind.MIXED, false);
        createProduct(seller, beadsProduct(category(), "Muncuqlu bilərzik"));
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.PRECIOUS))
                        .with(seller.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.seller_kind_conflict"));
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.FASHION))
                        .with(seller.token()))
                .andExpect(status().isOk());

        // A store whose documents were checked stays a precious-metal seller.
        Seller checked = seller(SellerKind.PRECIOUS, false);
        jdbc.update("UPDATE stores SET documents_status = 'VERIFIED' WHERE id = ?", checked.storeId());
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Test Zərgər", SellerKind.FASHION))
                        .with(checked.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.seller_kind_conflict"));
    }

    @Test
    void aBlockedStoreIsReadOnly() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", seller.storeId());
        mvc.perform(get("/api/v1/merchant/store").with(seller.token())).andExpect(status().isOk());
        mvc.perform(json(put("/api/v1/merchant/store"), profileJson("Yeni", SellerKind.PRECIOUS)).with(seller.token()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("merchant.store_blocked"));
        mvc.perform(json(post("/api/v1/merchant/products"), beadsProduct(category(), "Muncuq")).with(seller.token()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("merchant.store_blocked"));
    }

    @Test
    void theDashboardCountsProductsPerStatusAndDoesNotInventViews() throws Exception {
        Seller seller = seller(SellerKind.FASHION, false);
        createProduct(seller, beadsProduct(category(), "Muncuqlu bilərzik"));
        createProduct(seller, beadsProduct(category(), "Dəri bilərzik"));
        mvc.perform(get("/api/v1/merchant/dashboard").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.views").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.whatsappClicks").value(0))
                .andExpect(jsonPath("$.whatsappClicksByQuestion.SIZE").value(0))
                .andExpect(jsonPath("$.whatsappClicksByQuestion.GENERAL").value(0))
                .andExpect(jsonPath("$.counts.DRAFT").value(2))
                .andExpect(jsonPath("$.counts.APPROVED").value(0))
                .andExpect(jsonPath("$.counts.IN_REVIEW").value(0));
    }

    @Test
    void errorsSpeakTheRequestLanguage() throws Exception {
        long userId = newMerchant();
        mvc.perform(get("/api/v1/merchant/store").with(merchant(userId)))
                .andExpect(jsonPath("$.detail").value("Hələ mağazanız yoxdur. Əvvəlcə mağaza müraciəti göndərin."));
        mvc.perform(get("/api/v1/merchant/store").header("Accept-Language", "en").with(merchant(userId)))
                .andExpect(jsonPath("$.detail").value("You do not have a store yet. Apply with a store first."));
        mvc.perform(get("/api/v1/merchant/store").header("Accept-Language", "ru").with(merchant(userId)))
                .andExpect(jsonPath("$.detail")
                        .value("У вас ещё нет магазина. Сначала отправьте заявку на магазин."));
    }

    private String slugOf(Seller seller) {
        return jdbc.queryForObject("SELECT slug FROM stores WHERE id = ?", String.class, seller.storeId());
    }

    private static String profileJson(String name, SellerKind kind) {
        return """
                {"name": "%s", "whatsapp": "+994 55 765 43 21", "city": "Gəncə", "address": "Atatürk prospekti 5",
                 "social": "https://instagram.com/test", "description": "", "openingHours": "", "sellerKind": "%s"}
                """.formatted(name, kind);
    }
}
