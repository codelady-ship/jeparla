package az.jeparla.crm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

/** The store's own books (#362): the sums of a month, and nobody but the store reads or changes them. */
@AuthIntegrationTest
class CrmApiTests extends MerchantApiTestBase {

    private static final String CRM = "/api/v1/merchant/crm";

    private void sale(Seller seller, String day, String title, String price, String cost, boolean open)
            throws Exception {
        mvc.perform(json(post(CRM + "/sales"), saleJson(day, title, price, cost, open)).with(seller.token()))
                .andExpect(status().isCreated());
    }

    private static String saleJson(String day, String title, String price, String cost, boolean open) {
        return "{\"day\": \"%s\", \"title\": \"%s\", \"price\": \"%s\", \"cost\": %s, \"open\": %s}".formatted(day,
                title, price, cost == null ? "null" : "\"" + cost + "\"", open);
    }

    private void expense(Seller seller, String day, String kind, String amount) throws Exception {
        mvc.perform(json(post(CRM + "/expenses"), "{\"day\": \"%s\", \"kind\": \"%s\", \"amount\": \"%s\"}"
                .formatted(day, kind, amount)).with(seller.token())).andExpect(status().isCreated());
    }

    @Test
    void aMonthAddsUp() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        sale(seller, "2026-11-30", "Keçən ay", "500", "300", false);
        sale(seller, "2026-12-01", "Üzük", "300.50", "200.25", false);
        sale(seller, "2026-12-31", "Sırğa", "90", "100", false);
        sale(seller, "2026-12-10", "Sep", "50", null, false);
        sale(seller, "2026-12-20", "Sifariş", "1000", "700", true);
        expense(seller, "2026-12-05", "RENT", "60");
        expense(seller, "2026-12-06", "ADS", "20.10");
        expense(seller, "2026-12-07", "ADS", "45");
        mvc.perform(json(put(CRM + "/goal"), "{\"month\": \"2026-12\", \"amount\": \"600\"}").with(seller.token()))
                .andExpect(status().isNoContent());

        mvc.perform(get(CRM + "?month=2026-12").with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.sales[*].title", contains("Sırğa", "Sifariş", "Sep", "Üzük")))
                .andExpect(jsonPath("$.revenue").value("440.50"))
                .andExpect(jsonPath("$.cost").value("300.25"))
                .andExpect(jsonPath("$.expensesTotal").value("125.10"))
                .andExpect(jsonPath("$.profit").value("15.15"))
                .andExpect(jsonPath("$.openOrders").value(1))
                .andExpect(jsonPath("$.withoutCost").value(1))
                .andExpect(jsonPath("$.belowCost", contains("Sırğa")))
                .andExpect(jsonPath("$.goal").value("600.00"))
                .andExpect(jsonPath("$.goalLeft").value("159.50"))
                .andExpect(jsonPath("$.previousRevenue").value("500.00"))
                .andExpect(jsonPath("$.change").value("-59.50"))
                .andExpect(jsonPath("$.topExpense.kind").value("ADS"))
                .andExpect(jsonPath("$.topExpense.amount").value("65.10"));

        mvc.perform(json(put(CRM + "/goal"), "{\"month\": \"2026-12\", \"amount\": null}").with(seller.token()))
                .andExpect(status().isNoContent());
        mvc.perform(get(CRM + "?month=2026-10").with(seller.token())).andExpect(jsonPath("$.sales", hasSize(0)))
                .andExpect(jsonPath("$.profit").value("0.00")).andExpect(jsonPath("$.goal").isEmpty())
                .andExpect(jsonPath("$.previousRevenue").isEmpty()).andExpect(jsonPath("$.topExpense").isEmpty());
    }

    @Test
    void onlyTheStoreItselfReadsAndChangesItsBooks() throws Exception {
        Seller owner = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.FASHION, true);
        sale(owner, "2026-12-01", "Üzük", "300", "200", false);
        expense(owner, "2026-12-01", "RENT", "60");
        String books = body(mvc.perform(get(CRM + "?month=2026-12").with(owner.token())).andReturn());
        int sale = JsonPath.read(books, "$.sales[0].id");
        int expense = JsonPath.read(books, "$.expenses[0].id");
        String change = saleJson("2026-12-02", "Dəyişdi", "1", null, true);

        mvc.perform(get(CRM + "?month=2026-12").with(other.token())).andExpect(jsonPath("$.sales", hasSize(0)))
                .andExpect(jsonPath("$.expenses", hasSize(0)));
        mvc.perform(json(put(CRM + "/sales/" + sale), change).with(other.token())).andExpect(status().isNotFound());
        mvc.perform(delete(CRM + "/sales/" + sale).with(other.token())).andExpect(status().isNotFound());
        mvc.perform(delete(CRM + "/expenses/" + expense).with(other.token())).andExpect(status().isNotFound());
        mvc.perform(get(CRM + "?month=2026-12").with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(get(CRM + "?month=2026-12")).andExpect(status().isUnauthorized());
        assertThat(body(mvc.perform(get(CRM + "?month=2026-12").with(owner.token())).andReturn())).isEqualTo(books);

        mvc.perform(json(put(CRM + "/sales/" + sale), change).with(owner.token())).andExpect(status().isNoContent());
        mvc.perform(delete(CRM + "/expenses/" + expense).with(owner.token())).andExpect(status().isNoContent());
        mvc.perform(get(CRM + "?month=2026-12").with(owner.token()))
                .andExpect(jsonPath("$.sales[0].title").value("Dəyişdi")).andExpect(jsonPath("$.openOrders").value(1))
                .andExpect(jsonPath("$.expenses", hasSize(0)));
    }

    @Test
    void refusesWhatCannotBeRight() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        for (String bad : new String[] {saleJson("2026-12-01", " ", "10", null, false),
                saleJson("2026-12-01", "Üzük", "0", null, false), saleJson("2026-12-01", "Üzük", "10.123", null, false),
                saleJson("2026-12-01", "Üzük", "10", "-1", false), saleJson("1026-12-01", "Üzük", "10", null, false)}) {
            mvc.perform(json(post(CRM + "/sales"), bad).with(seller.token())).andExpect(status().isBadRequest());
        }
        mvc.perform(get(CRM + "?month=december").with(seller.token())).andExpect(status().isBadRequest());
        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", seller.storeId());
        mvc.perform(json(post(CRM + "/sales"), saleJson("2026-12-01", "Üzük", "10", null, false)).with(seller.token()))
                .andExpect(status().isForbidden());
    }
}
