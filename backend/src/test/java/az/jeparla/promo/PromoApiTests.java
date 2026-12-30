package az.jeparla.promo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.auth.AccountDeletionService;
import az.jeparla.auth.dto.DeleteAccountRequest;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/** Promo codes (#399): one use, in one store, both sides confirm, and only the admin sees the customer. */
@AuthIntegrationTest
class PromoApiTests extends MerchantApiTestBase {

    @Autowired
    private AccountDeletionService deletion;

    @Autowired
    private PasswordEncoder passwords;

    private static final String PROMO = "/api/v1/promo";
    private static final String STORE = "/api/v1/merchant/promo";
    private static final String ADMIN = "/api/v1/admin/promo";
    private static final AtomicInteger PHONE = new AtomicInteger(7_000_000);

    private static JwtRequestPostProcessor admin(long userId) {
        return jwt().jwt(token -> token.subject(String.valueOf(userId)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private static String nextPhone() {
        return "+99450" + PHONE.incrementAndGet();
    }

    private static String person(String phone) {
        return "{\"name\": \"Test Alıcı\", \"phone\": \"%s\"}".formatted(phone);
    }

    private String newCode(long buyer) throws Exception {
        return JsonPath.read(body(mvc.perform(json(post(PROMO), person(nextPhone())).with(buyer(buyer)))
                .andExpect(status().isOk()).andReturn()), "$.code");
    }

    private Seller openStore(int percent) throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        mvc.perform(json(put(STORE), "{\"percent\": %d, \"enabled\": true}".formatted(percent)).with(seller.token()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.percent").value(percent));
        return seller;
    }

    private int enter(Seller seller, String code) throws Exception {
        return mvc.perform(json(post(STORE + "/uses"), "{\"code\": \"%s\"}".formatted(code)).with(seller.token()))
                .andReturn().getResponse().getStatus();
    }

    @Test
    void eachRoleHasItsOwnPart() throws Exception {
        long buyer = newBuyer();
        mvc.perform(get("/api/v1/promo-stores")).andExpect(status().isOk());
        mvc.perform(get(PROMO)).andExpect(status().isUnauthorized());
        mvc.perform(get(STORE).with(buyer(buyer))).andExpect(status().isForbidden());
        mvc.perform(get(ADMIN + "/uses").with(buyer(buyer))).andExpect(status().isForbidden());
        mvc.perform(get(ADMIN + "/report").with(merchant(newMerchant()))).andExpect(status().isForbidden());
    }

    @Test
    void oneCodePerAccountAndPhone() throws Exception {
        long buyer = newBuyer();
        String phone = nextPhone();
        mvc.perform(json(post(PROMO), person("12")).with(buyer(buyer))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("promo.phone"));
        String code = JsonPath.read(body(mvc.perform(json(post(PROMO), person(phone)).with(buyer(buyer)))
                .andExpect(status().isOk()).andReturn()), "$.code");
        mvc.perform(json(post(PROMO), person(nextPhone())).with(buyer(buyer))).andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(code));
        mvc.perform(json(post(PROMO), person(phone)).with(buyer(newBuyer()))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("promo.phone_used"));
    }

    /** The values of a refused row (name, phone, email) must not reach the log through the error text. */
    @Test
    void aRefusedRowIsNotRepeatedInTheErrorText() throws Exception {
        long buyer = newBuyer();
        String phone = nextPhone();
        String insert = "INSERT INTO promo_codes (code, user_id, customer_name, customer_phone) VALUES (?, ?, ?, ?)";
        assertThatThrownBy(() -> jdbc.update(insert, "JP-TESTTEST", buyer, "Ad", phone))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("promo_codes_name").hasMessageNotContaining(phone);

        mvc.perform(json(post(PROMO), person(phone)).with(buyer(buyer))).andExpect(status().isOk());
        assertThatThrownBy(() -> jdbc.update(insert, "JP-TESTTEST", newBuyer(), "Test Alıcı", phone))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("promo_codes_customer_phone_key").hasMessageNotContaining(phone);
    }

    @Test
    void aNameOfSpacesAndOneLetterIsRefusedBeforeTheDatabase() throws Exception {
        mvc.perform(json(post(PROMO), "{\"name\": \"A  \", \"phone\": \"%s\"}".formatted(nextPhone()))
                .with(buyer(newBuyer()))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("name"));
    }

    @Test
    void bothSidesConfirmOnceAndOnlyTheAdminSeesWho() throws Exception {
        Seller seller = openStore(10);
        Seller other = openStore(5);
        long buyer = newBuyer();
        String code = newCode(buyer);

        mvc.perform(json(post(STORE + "/uses"), "{\"code\": \"%s\"}".formatted(code.toLowerCase())).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.uses[0].code").value(code))
                .andExpect(jsonPath("$.uses[0].customerName").doesNotExist())
                .andExpect(jsonPath("$.uses[0].customerConfirmedAt").isEmpty());
        assertThat(enter(seller, code)).as("the same code again").isEqualTo(409);
        assertThat(enter(other, code)).as("the same code in another store").isEqualTo(409);
        assertThat(enter(seller, "JP-22222222")).as("an unknown code").isEqualTo(404);

        mvc.perform(json(post(PROMO + "/confirm"), "{\"storeId\": %d}".formatted(other.storeId())).with(buyer(buyer)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("promo.other_store"));
        String report = ADMIN + "/report";
        String row = "$.stores[?(@.storeId == " + seller.storeId() + ")].";
        JwtRequestPostProcessor admin = admin(newBuyer());
        mvc.perform(get(report).with(admin)).andExpect(jsonPath(row + "confirmed").value(0))
                .andExpect(jsonPath(row + "storeOnly").value(1));
        mvc.perform(json(post(PROMO + "/confirm"), "{\"storeId\": %d}".formatted(seller.storeId())).with(buyer(buyer)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.use.percent").value(10))
                .andExpect(jsonPath("$.use.customerConfirmedAt").isNotEmpty());
        mvc.perform(get(report).with(admin)).andExpect(jsonPath(row + "confirmed").value(1))
                .andExpect(jsonPath(row + "storeOnly").value(0));
        String use = "$.content[?(@.code == '" + code + "')].";
        mvc.perform(get(ADMIN + "/uses?size=100").with(admin))
                .andExpect(jsonPath(use + "customerName").value("Test Alıcı"));

        // The sale stays without a person after the account is deleted.
        jdbc.update("DELETE FROM users WHERE id = ?", buyer);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM promo_uses WHERE code = ? AND code_id IS NULL",
                Long.class, code)).isEqualTo(1);
    }

    @Test
    void aStoreThatDidNotOptInTakesNoCode() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long buyer = newBuyer();
        String code = newCode(buyer);
        mvc.perform(json(post(STORE + "/uses"), "{\"code\": \"%s\"}".formatted(code)).with(seller.token()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("promo.not_enabled"));
        mvc.perform(json(post(PROMO + "/confirm"), "{\"storeId\": %d}".formatted(seller.storeId())).with(buyer(buyer)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("promo.store_closed"));
    }

    @Test
    void twoStoresAtOnceGetOneUse() throws Exception {
        Seller first = openStore(10);
        Seller second = openStore(10);
        String code = newCode(newBuyer());
        try (ExecutorService threads = Executors.newFixedThreadPool(2)) {
            List<Callable<Integer>> calls = List.of(() -> enter(first, code), () -> enter(second, code));
            List<Integer> answers = new java.util.ArrayList<>();
            for (Future<Integer> answer : threads.invokeAll(calls)) {
                answers.add(answer.get());
            }
            assertThat(answers).containsExactlyInAnyOrder(200, 409);
        }
    }

    @Test
    void anInfluencerCodeIsASecondCodeOnTheSale() throws Exception {
        JwtRequestPostProcessor admin = admin(newBuyer());
        String influencer = body(mvc.perform(json(post(ADMIN + "/influencers"), "{\"name\": \"Test Bloger\"}")
                .with(admin)).andExpect(status().isCreated()).andReturn());
        String influencerCode = JsonPath.read(influencer, "$.code");
        Number id = JsonPath.read(influencer, "$.id");
        Seller seller = openStore(10);
        assertThat(enter(seller, influencerCode)).as("not a customer's code").isEqualTo(404);
        String both = "{\"code\": \"%s\", \"influencerCode\": \"%s\"}".formatted(newCode(newBuyer()), influencerCode);
        mvc.perform(json(post(STORE + "/uses"), both).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.uses[0].influencerCode").value(influencerCode));

        mvc.perform(json(put(ADMIN + "/influencers/" + id), "{\"active\": false}").with(admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.active").value(false));
        String late = "{\"code\": \"%s\", \"influencerCode\": \"%s\"}".formatted(newCode(newBuyer()), influencerCode);
        mvc.perform(json(post(STORE + "/uses"), late).with(seller.token())).andExpect(status().isNotFound());
    }

    private int askForCode(String phone) throws Exception {
        return mvc.perform(json(post(PROMO), person(phone)).with(buyer(newBuyer()))).andReturn().getResponse()
                .getStatus();
    }

    /** #441: deleting the account and opening a new one does not give a second discount. */
    @Test
    void aUsedNumberGetsNoSecondCodeAfterTheAccountIsDeleted() throws Exception {
        Seller seller = openStore(10);
        long buyer = newBuyer();
        jdbc.update("UPDATE users SET password_hash = ? WHERE id = ?", passwords.encode("parol123"), buyer);
        String phone = nextPhone();
        String code = JsonPath.read(body(mvc.perform(json(post(PROMO), person(phone)).with(buyer(buyer)))
                .andExpect(status().isOk()).andReturn()), "$.code");
        assertThat(enter(seller, code)).isEqualTo(200);

        deletion.delete(buyer, new DeleteAccountRequest("parol123"));

        mvc.perform(json(post(PROMO), person(phone)).with(buyer(newBuyer()))).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("promo.phone_used"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM promo_codes WHERE customer_phone = ?", Long.class, phone))
                .as("neither the old nor the refused row").isZero();
        assertThat(jdbc.queryForList("SELECT phone_hash FROM promo_used_phones", String.class)).isNotEmpty()
                .allMatch(hash -> hash.matches("hmac-sha256:[0-9a-f]{64}"));
        assertThat(askForCode(nextPhone())).as("another number").isEqualTo(200);
    }

    /** #696: the admin frees a number somebody else used; only a kept trace, never a number of an existing account. */
    @Test
    void theAdminFreesANumberOfADeletedAccount() throws Exception {
        Seller seller = openStore(10);
        long buyer = newBuyer();
        jdbc.update("UPDATE users SET password_hash = ? WHERE id = ?", passwords.encode("parol123"), buyer);
        String phone = nextPhone();
        String code = JsonPath.read(body(mvc.perform(json(post(PROMO), person(phone)).with(buyer(buyer)))
                .andExpect(status().isOk()).andReturn()), "$.code");
        assertThat(enter(seller, code)).isEqualTo(200);
        long admin = newBuyer();
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'ADMIN'",
                admin);
        String release = "{\"phone\": \"%s\"}".formatted(phone);

        mvc.perform(json(post(ADMIN + "/phones/release"), release).with(admin(admin)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("promo.phone_in_account"));
        deletion.delete(buyer, new DeleteAccountRequest("parol123"));
        assertThat(askForCode(phone)).isEqualTo(409);

        mvc.perform(json(post(ADMIN + "/phones/release"), release).with(buyer(newBuyer())))
                .andExpect(status().isForbidden());
        mvc.perform(json(post(ADMIN + "/phones/release"), "{\"phone\": \"12\"}").with(admin(admin)))
                .andExpect(status().isBadRequest());
        mvc.perform(json(post(ADMIN + "/phones/release"), release).with(admin(admin)))
                .andExpect(status().isNoContent());
        mvc.perform(json(post(ADMIN + "/phones/release"), release).with(admin(admin)))
                .andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'PROMO_PHONE_RELEASED' "
                + "AND actor_id = ? AND target_name IS NULL", Long.class, admin)).isOne();
        assertThat(askForCode(phone)).isEqualTo(200);
        // Other tests of this database count the active admins.
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", admin);
    }

    @Test
    void anUnusedNumberIsFreeAgainAfterTheAccountIsDeleted() throws Exception {
        long buyer = newBuyer();
        jdbc.update("UPDATE users SET password_hash = ? WHERE id = ?", passwords.encode("parol123"), buyer);
        String phone = nextPhone();
        mvc.perform(json(post(PROMO), person(phone)).with(buyer(buyer))).andExpect(status().isOk());

        deletion.delete(buyer, new DeleteAccountRequest("parol123"));

        assertThat(askForCode(phone)).isEqualTo(200);
    }

    /** #442: confirmed by the store 100 days ago and by the customer today is a customer of this report. */
    @Test
    void aSaleCountsOnTheDayOfItsSecondConfirmation() throws Exception {
        Seller seller = openStore(10);
        long buyer = newBuyer();
        String code = newCode(buyer);
        assertThat(enter(seller, code)).isEqualTo(200);
        jdbc.update("UPDATE promo_uses SET store_confirmed_at = now() - INTERVAL '100 days',"
                + " created_at = now() - INTERVAL '100 days' WHERE code = ?", code);
        String row = "$.stores[?(@.storeId == " + seller.storeId() + ")].";
        JwtRequestPostProcessor admin = admin(newBuyer());
        mvc.perform(get(ADMIN + "/report").with(admin)).andExpect(jsonPath(row + "storeOnly").value(0));

        mvc.perform(json(post(PROMO + "/confirm"), "{\"storeId\": %d}".formatted(seller.storeId())).with(buyer(buyer)))
                .andExpect(status().isOk());

        mvc.perform(get(ADMIN + "/report").with(admin)).andExpect(jsonPath(row + "confirmed").value(1));
    }

    /** #440: a store that enters no code still shows how many people Jeparla sent to it, and from where. */
    @Test
    void theReportShowsContactsAndSourcesOfAStoreWithoutCodes() throws Exception {
        ensureQuote(Metal.GOLD);
        Seller seller = seller(SellerKind.PRECIOUS, true);
        long product = createProduct(seller, goldProduct(category(), fineness(Metal.GOLD), "1000.00"));
        jdbc.update("INSERT INTO product_contact_clicks (product_id, day, clicks) VALUES (?, current_date - 1, 4),"
                + " (?, current_date - 2, 3), (?, current_date - 200, 50)", product, product, product);
        jdbc.update("INSERT INTO store_referral_counts (store_id, day, source, visits) VALUES"
                + " (?, current_date - 1, 'TIKTOK', 2), (?, current_date - 1, 'INSTAGRAM', 5),"
                + " (?, current_date - 200, 'QR', 9)", seller.storeId(), seller.storeId(), seller.storeId());

        String row = "$.stores[?(@.storeId == " + seller.storeId() + ")].";
        mvc.perform(get(ADMIN + "/report").with(admin(newBuyer()))).andExpect(status().isOk())
                .andExpect(jsonPath(row + "contacts").value(7)).andExpect(jsonPath(row + "confirmed").value(0))
                .andExpect(jsonPath(row + "sources[*].source").value(contains("INSTAGRAM", "TIKTOK")))
                .andExpect(jsonPath(row + "sources[0].visits").value(5));
    }
}
