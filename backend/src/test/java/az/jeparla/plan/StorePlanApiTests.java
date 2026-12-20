package az.jeparla.plan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.common.ratelimit.RateLimitPolicy;
import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.store.StorePlanPeriod;
import az.jeparla.support.AuthIntegrationTest;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;

/** Store plans on PostgreSQL (#397): the free start, the admin's change, the seller's request and the notices. */
@AuthIntegrationTest
class StorePlanApiTests extends MerchantApiTestBase {

    private static final String PLAN = "{\"plan\": \"%s\", \"planEndsOn\": \"%s\"}";

    @Autowired
    private StorePlanNoticeJob job;

    private final LocalDate today = LocalDate.now(StorePlanPeriod.ZONE);

    private static JwtRequestPostProcessor admin(long userId) {
        return jwt().jwt(token -> token.subject(String.valueOf(userId)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private static String planPath(long storeId) {
        return "/api/v1/admin/stores/" + storeId + "/plan";
    }

    /** An account with the ADMIN role in the database, so it gets the notices. */
    private long newAdmin() {
        long id = newBuyer();
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'ADMIN'", id);
        return id;
    }

    private void change(long storeId, String plan, LocalDate endsOn, long adminId) throws Exception {
        mvc.perform(json(put(planPath(storeId)), PLAN.formatted(plan, endsOn)).with(admin(adminId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value(plan))
                .andExpect(jsonPath("$.planEndsOn").value(endsOn.toString()))
                .andExpect(jsonPath("$.planRequestedAt").isEmpty());
    }

    private long audits(long storeId, String action) {
        return count(jdbc, "SELECT count(*) FROM audit_logs WHERE target_type = 'STORE' AND target_id = ? AND action = ?",
                String.valueOf(storeId), action);
    }

    private long notices(long user, String kind, long storeId) {
        return count(jdbc, "SELECT count(*) FROM notifications n JOIN stores s ON n.link = '/admin/stores?q=' || s.slug"
                + " WHERE n.user_id = ? AND n.kind = ? AND s.id = ?", user, kind, storeId);
    }

    private static long count(JdbcTemplate jdbc, String sql, Object... args) {
        Long value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    @Test
    void aNewStoreIsFreeForAMonthAndBothSidesSeeIt() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String end = today.plusMonths(1).toString();
        mvc.perform(get("/api/v1/merchant/store").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("FREE"))
                .andExpect(jsonPath("$.planEndsOn").value(end))
                .andExpect(jsonPath("$.planRequestedAt").isEmpty());
        mvc.perform(get("/api/v1/admin/stores/" + seller.storeId()).with(admin(newBuyer())))
                .andExpect(jsonPath("$.plan").value("FREE"))
                .andExpect(jsonPath("$.planEndsOn").value(end))
                .andExpect(jsonPath("$.createdAt").isNotEmpty());
    }

    @Test
    void anAdminSetsExtendsAndReturnsThePlan() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, true);
        change(seller.storeId(), "PREMIUM", today.plusMonths(3), adminId);
        change(seller.storeId(), "PREMIUM", today.plusMonths(6), adminId);
        // Again the same: nothing to change, nothing to audit.
        change(seller.storeId(), "PREMIUM", today.plusMonths(6), adminId);
        change(seller.storeId(), "FREE", today.plusMonths(1), adminId);
        assertThat(audits(seller.storeId(), "STORE_PLAN_PREMIUM")).isOne();
        assertThat(audits(seller.storeId(), "STORE_PLAN_DATE_CHANGED")).isOne();
        assertThat(audits(seller.storeId(), "STORE_PLAN_FREE")).isOne();
        assertThat(jdbc.queryForObject("SELECT details ->> 'fromEndsOn' FROM audit_logs WHERE target_id = ?"
                + " AND action = 'STORE_PLAN_FREE'", String.class, String.valueOf(seller.storeId())))
                .isEqualTo(today.plusMonths(6).toString());
    }

    @Test
    void theEndDateIsChecked() throws Exception {
        long adminId = newBuyer();
        Seller seller = seller(SellerKind.PRECIOUS, true);
        for (String body : new String[] {
                PLAN.formatted("PREMIUM", today.minusDays(1)),
                PLAN.formatted("PREMIUM", today.plusYears(5).plusDays(1)),
                PLAN.formatted("FREE", today.minusDays(1))}) { // before the join day
            mvc.perform(json(put(planPath(seller.storeId())), body).with(admin(adminId)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("admin.plan_end_invalid"));
        }
        mvc.perform(json(put(planPath(seller.storeId())), "{\"plan\": \"PREMIUM\"}").with(admin(adminId)))
                .andExpect(status().isBadRequest());
        mvc.perform(json(put(planPath(999_999_999L)), PLAN.formatted("PREMIUM", today)).with(admin(adminId)))
                .andExpect(status().isNotFound());
    }

    @Test
    void onlyAnAdminWhoDoesNotOwnTheStoreChangesThePlan() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        String body = PLAN.formatted("PREMIUM", today.plusMonths(1));
        mvc.perform(json(put(planPath(seller.storeId())), body)).andExpect(status().isUnauthorized());
        mvc.perform(json(put(planPath(seller.storeId())), body).with(buyer(newBuyer())))
                .andExpect(status().isForbidden());
        mvc.perform(json(put(planPath(seller.storeId())), body).with(seller.token()))
                .andExpect(status().isForbidden());
        mvc.perform(json(put(planPath(seller.storeId())), body).with(admin(seller.userId())))
                .andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT plan FROM stores WHERE id = ?", String.class, seller.storeId()))
                .isEqualTo("FREE");
    }

    @Test
    void aSellerAsksOnceAndTheAdminClosesTheRequest() throws Exception {
        long adminId = newAdmin();
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String request = "/api/v1/merchant/store/plan-request";
        mvc.perform(post(request)).andExpect(status().isUnauthorized());
        mvc.perform(post(request).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(post(request).with(merchant(newMerchant()))).andExpect(status().isNotFound());
        for (int i = 0; i < 2; i++) {
            mvc.perform(post(request).with(seller.token()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.storeId").value(seller.storeId()))
                    // Asking changes nothing about the plan.
                    .andExpect(jsonPath("$.plan").value("FREE"))
                    .andExpect(jsonPath("$.planEndsOn").value(today.plusMonths(1).toString()))
                    .andExpect(jsonPath("$.planRequestedAt").isNotEmpty());
        }
        assertThat(notices(adminId, "STORE_PLAN_REQUESTED", seller.storeId())).isOne();
        assertThat(audits(seller.storeId(), "STORE_PLAN_REQUESTED")).isOne();
        mvc.perform(get("/api/v1/admin/stores/" + seller.storeId()).with(admin(adminId)))
                .andExpect(jsonPath("$.planRequestedAt").isNotEmpty());

        // The same plan and day: the request is closed, the plan stays.
        change(seller.storeId(), "FREE", today.plusMonths(1), adminId);
        assertThat(audits(seller.storeId(), "STORE_PLAN_REQUEST_CLOSED")).isOne();
        mvc.perform(post(request).with(seller.token())).andExpect(status().isOk());
        assertThat(notices(adminId, "STORE_PLAN_REQUESTED", seller.storeId())).isEqualTo(2);
        change(seller.storeId(), "PREMIUM", today.plusMonths(2), adminId);

        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", seller.storeId());
        mvc.perform(post(request).with(seller.token()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("merchant.store_blocked"));
    }

    @Test
    void planRequestsOfOneAccountAreLimited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, true);
        Seller other = seller(SellerKind.PRECIOUS, true);
        String request = "/api/v1/merchant/store/plan-request";
        // Repeating an open request counts too.
        for (int i = 0; i < RateLimitPolicy.PLAN_REQUEST_ACCOUNT.defaultLimit(); i++) {
            mvc.perform(post(request).with(seller.token())).andExpect(status().isOk());
        }
        mvc.perform(post(request).with(seller.token()))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("rate_limited"));
        mvc.perform(post(request).with(other.token())).andExpect(status().isOk());
    }

    @Test
    void theAdminsAreToldOnceBeforeAndOnceAtTheEndAndNothingIsHidden() throws Exception {
        long adminId = newAdmin();
        long store = seller(SellerKind.PRECIOUS, true).storeId();
        LocalDate end = today.plusMonths(1);

        job.run(end.minusDays(8));
        assertThat(notices(adminId, "STORE_PLAN_ENDING", store)).isZero();
        job.run(end.minusDays(7));
        job.run(end.minusDays(7));
        job.run(end.minusDays(3));
        assertThat(notices(adminId, "STORE_PLAN_ENDING", store)).isOne();
        assertThat(notices(adminId, "STORE_PLAN_ENDED", store)).isZero();
        job.run(end);
        job.run(end.plusDays(1));
        assertThat(notices(adminId, "STORE_PLAN_ENDING", store)).isOne();
        assertThat(notices(adminId, "STORE_PLAN_ENDED", store)).isOne();
        // In the app only.
        assertThat(count(jdbc, "SELECT count(*) FROM email_outbox WHERE user_id = ?", adminId)).isZero();
        assertThat(jdbc.queryForObject("SELECT status FROM stores WHERE id = ?", String.class, store))
                .isEqualTo("APPROVED");

        // A new end date is told about again.
        LocalDate extended = today.plusMonths(2);
        change(store, "PREMIUM", extended, adminId);
        job.run(extended.minusDays(5));
        assertThat(notices(adminId, "STORE_PLAN_ENDING", store)).isEqualTo(2);
    }

    @Test
    void aPeriodAlreadyOverGetsOnlyTheEndedNoticeAndAStoreInReviewNone() throws Exception {
        long adminId = newAdmin();
        long over = seller(SellerKind.PRECIOUS, true).storeId();
        long pending = seller(SellerKind.PRECIOUS, false).storeId();
        jdbc.update("UPDATE stores SET plan_ends_on = ? WHERE id IN (?, ?)", today.minusDays(20), over, pending);
        job.run(today);
        assertThat(notices(adminId, "STORE_PLAN_ENDED", over)).isOne();
        assertThat(notices(adminId, "STORE_PLAN_ENDING", over)).isZero();
        assertThat(notices(adminId, "STORE_PLAN_ENDED", pending)).isZero();
    }
}
