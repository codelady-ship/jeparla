package az.jeparla.teamchat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.product.Metal;
import az.jeparla.product.Product;
import az.jeparla.retention.RetentionStore;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Customers, stores and guests write to the team (#641): each reads only the own conversation, admins answer. */
@AuthIntegrationTest
class TeamChatApiTests extends MerchantApiTestBase {

    private static final String CHAT = "/api/v1/team-chat";
    private static final String ADMIN = "/api/v1/admin/team-chats";
    private static final String KEY = "X-Team-Chat-Key";

    @Autowired
    private RetentionStore retention;

    private long admin;

    @BeforeEach
    void anActiveAdmin() {
        admin = tx.execute(status -> data.admin().getId());
    }

    /** Other tests of this database count the active admins and the waiting conversations. */
    @AfterEach
    void nothingLeft() {
        jdbc.update("DELETE FROM team_chats");
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", admin);
    }

    private static String message(UUID id, String text, String product) {
        return "{\"id\": \"%s\", \"text\": \"%s\", \"product\": %s}".formatted(id, text,
                product == null ? "null" : "\"" + product + "\"");
    }

    private static String message(String text) {
        return message(UUID.randomUUID(), text, null);
    }

    private ResultActions write(RequestPostProcessor who, String message) throws Exception {
        return mvc.perform(json(post(CHAT + "/messages"), message).with(who));
    }

    private ResultActions start(String ip, String contact) throws Exception {
        return mvc.perform(json(post(CHAT + "/guest"), """
                {"name": "Leyla  Test", "contact": "%s", "message": %s}
                """.formatted(contact, message("Salam"))).with(request -> {
                    request.setRemoteAddr(ip);
                    return request;
                }));
    }

    private ResultActions asAdmin(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.with(jwt().jwt(token -> token.subject(String.valueOf(admin)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))));
    }

    private int chatId() {
        return jdbc.queryForObject("SELECT max(id) FROM team_chats", Integer.class);
    }

    @Test
    void anAccountWritesAndOnlyItReadsTheAnswer() throws Exception {
        long buyer = newBuyer();
        mvc.perform(get(CHAT).with(buyer(buyer))).andExpect(status().isOk())
                .andExpect(jsonPath("$.writer").value("CUSTOMER")).andExpect(jsonPath("$.status").isEmpty())
                .andExpect(jsonPath("$.messages.length()").value(0));
        UUID id = UUID.randomUUID();
        for (int i = 0; i < 2; i++) {
            // The answer to the first try was lost: the browser sends the same message again.
            write(buyer(buyer), message(id, "Sifarişim haqqında <b>sual</b>", null)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.messages.length()").value(1))
                    .andExpect(jsonPath("$.messages[0].text").value("Sifarişim haqqında <b>sual</b>"));
        }
        int chat = chatId();
        asAdmin(json(post(ADMIN + "/" + chat + "/messages"), message("Buyurun"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.waiting").value(false));

        String mine = body(mvc.perform(get(CHAT).with(buyer(buyer))).andExpect(jsonPath("$.unread").value(1))
                .andExpect(jsonPath("$.messages[1].from").value("TEAM"))
                .andExpect(jsonPath("$.messages[1].text").value("Buyurun")).andReturn());
        assertThat(mine).as("not which admin").doesNotContain("admin");
        int seq = JsonPath.read(mine, "$.messages[1].seq");
        mvc.perform(json(post(CHAT + "/read"), "{\"seq\": " + (seq + 100_000) + "}").with(buyer(buyer)))
                .andExpect(status().isNoContent());
        mvc.perform(get(CHAT + "/unread-count").with(buyer(buyer))).andExpect(jsonPath("$.unread").value(0));
        asAdmin(json(post(ADMIN + "/" + chat + "/messages"), message("Daha bir cavab"))).andExpect(status().isOk());
        mvc.perform(get(CHAT + "/new").param("after", String.valueOf(seq)).with(buyer(buyer)))
                .andExpect(jsonPath("$.messages.length()").value(1)).andExpect(jsonPath("$.unread").value(1));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM notifications WHERE user_id = ? AND kind = 'TEAM_CHAT_ANSWERED'",
                Long.class, buyer)).isEqualTo(2);

        long other = newBuyer();
        mvc.perform(get(CHAT).with(buyer(other))).andExpect(jsonPath("$.messages.length()").value(0));
        mvc.perform(get(CHAT + "/older").param("before", String.valueOf(seq)).with(buyer(other)))
                .andExpect(status().isNotFound());
        for (MockHttpServletRequestBuilder request : List.of(get(ADMIN), get(ADMIN + "/" + chat),
                get(ADMIN + "/" + chat + "/new").param("after", "0"),
                json(post(ADMIN + "/" + chat + "/messages"), message("x")),
                json(put(ADMIN + "/" + chat + "/status"), "{\"open\": false}"), delete(ADMIN + "/" + chat))) {
            mvc.perform(request.with(buyer(buyer))).andExpect(status().isForbidden());
        }
        mvc.perform(get(ADMIN)).andExpect(status().isUnauthorized());
    }

    @Test
    void aGuestReadsTheConversationOnlyWithItsKey() throws Exception {
        mvc.perform(json(post(CHAT + "/messages"), message("Salam"))).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("team_chat.start"));
        for (String contact : List.of("salam", "12345", "a@b", "a b@c.az")) {
            start("203.0.113.71", contact).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("team_chat.contact"));
        }
        String key = JsonPath.read(body(start("203.0.113.72", "050 765 43 21").andExpect(status().isCreated())
                .andExpect(jsonPath("$.chat.name").value("Leyla Test")).andReturn()), "$.key");
        assertThat(key).hasSize(43);
        assertThat(jdbc.queryForMap("SELECT guest_hash, guest_contact FROM team_chats WHERE id = ?", chatId()))
                .containsEntry("guest_contact", "+994507654321").extractingByKey("guest_hash").isNotEqualTo(key);

        mvc.perform(json(post(CHAT + "/messages"), message("İkinci")).header(KEY, key)).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.length()").value(2));
        mvc.perform(get(CHAT)).andExpect(jsonPath("$.writer").value("GUEST"))
                .andExpect(jsonPath("$.messages.length()").value(0));
        mvc.perform(get(CHAT).header(KEY, key + "x")).andExpect(jsonPath("$.messages.length()").value(0));
        // Signed in on the same browser: the account's own conversation, not the guest's, but told that there is one.
        long buyer = newBuyer();
        mvc.perform(get(CHAT).header(KEY, key).with(buyer(buyer)))
                .andExpect(jsonPath("$.messages.length()").value(0)).andExpect(jsonPath("$.guestUnread").value(0));
        asAdmin(json(post(ADMIN + "/" + chatId() + "/messages"), message("Buyurun"))).andExpect(status().isOk());
        mvc.perform(get(CHAT).header(KEY, key).with(buyer(buyer)))
                .andExpect(jsonPath("$.unread").value(0)).andExpect(jsonPath("$.guestUnread").value(1));
        mvc.perform(get(CHAT).header(KEY, key + "x").with(buyer(buyer))).andExpect(jsonPath("$.guestUnread").isEmpty());
        mvc.perform(get(CHAT).header(KEY, key)).andExpect(jsonPath("$.guestUnread").isEmpty());
        mvc.perform(json(post(CHAT + "/messages"), message("Üçüncü")).header(KEY, key)).andExpect(status().isOk());

        asAdmin(get(ADMIN).param("stores", "false")).andExpect(jsonPath("$.waiting").value(1))
                .andExpect(jsonPath("$.chats.content[0].writer").value("GUEST"))
                .andExpect(jsonPath("$.chats.content[0].contact").value("+994507654321"));
        asAdmin(get(ADMIN).param("stores", "true")).andExpect(jsonPath("$.chats.content.length()").value(0));
    }

    @Test
    void aGuestWhoSendsTheFirstMessageAgainGoesOnWithTheSameConversation() throws Exception {
        UUID id = UUID.randomUUID();
        String keys = "";
        for (String said : List.of("Salam", "Salam", "Salam, düzəliş")) {
            keys += JsonPath.read(body(mvc.perform(json(post(CHAT + "/guest"), """
                    {"name": "Leyla", "contact": "leyla@example.com", "message": %s}
                    """.formatted(message(id, said, null))).with(request -> {
                        request.setRemoteAddr("203.0.113.75");
                        return request;
                    })).andExpect(status().isCreated()).andReturn()), "$.key") + " ";
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM team_chats", Long.class)).isOne();
        String[] key = keys.split(" ");
        asAdmin(json(post(ADMIN + "/" + chatId() + "/messages"), message("Buyurun"))).andExpect(status().isOk());
        mvc.perform(get(CHAT).header(KEY, key[2])).andExpect(jsonPath("$.messages.length()").value(3))
                .andExpect(jsonPath("$.messages[1].text").value("Salam, düzəliş"))
                .andExpect(jsonPath("$.messages[2].text").value("Buyurun"));
        // The key whose answer was lost opens nothing any more.
        mvc.perform(get(CHAT).header(KEY, key[0])).andExpect(jsonPath("$.messages.length()").value(0));

        // Later the id is only an id: it does not hand out the conversation.
        jdbc.update("UPDATE team_chats SET created_at = now() - interval '2 hours'");
        mvc.perform(json(post(CHAT + "/guest"), """
                {"name": "Leyla", "contact": "leyla@example.com", "message": %s}
                """.formatted(message(id, "Salam", null))).with(request -> {
                    request.setRemoteAddr("203.0.113.75");
                    return request;
                })).andExpect(status().isCreated()).andExpect(jsonPath("$.chat.messages.length()").value(1));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM team_chats", Long.class)).isEqualTo(2);
    }

    @Test
    void whatWasNotSeenIsShownFromEarlierDaysToo() throws Exception {
        long buyer = newBuyer();
        for (String said : List.of("Köhnə sual", "Sual")) {
            write(buyer(buyer), message(said)).andExpect(status().isOk());
        }
        int chat = chatId();
        for (String said : List.of("Bazar ertəsi", "Çərşənbə axşamı")) {
            asAdmin(json(post(ADMIN + "/" + chat + "/messages"), message(said))).andExpect(status().isOk());
        }
        jdbc.update("""
                UPDATE team_messages SET created_at = now() - CASE text WHEN 'Köhnə sual' THEN interval '9 days'
                    WHEN 'Sual' THEN interval '5 days' WHEN 'Bazar ertəsi' THEN interval '4 days'
                    ELSE interval '2 days' END WHERE chat_id = ?""", chat);
        String shown = body(mvc.perform(get(CHAT).with(buyer(buyer))).andExpect(jsonPath("$.unread").value(2))
                .andExpect(jsonPath("$.hasOlder").value(true)).andExpect(jsonPath("$.messages.length()").value(3))
                .andExpect(jsonPath("$.messages[0].text").value("Sual"))
                .andExpect(jsonPath("$.messages[1].text").value("Bazar ertəsi")).andReturn());
        int seq = JsonPath.read(shown, "$.messages[2].seq");
        mvc.perform(json(post(CHAT + "/read"), "{\"seq\": " + seq + "}").with(buyer(buyer)))
                .andExpect(status().isNoContent());
        // Seen, the question before the answers is still there.
        mvc.perform(get(CHAT).with(buyer(buyer))).andExpect(jsonPath("$.unread").value(0))
                .andExpect(jsonPath("$.messages[0].text").value("Sual"));
    }

    @Test
    void theListShowsNoTextAndASearchIsAudited() throws Exception {
        write(buyer(newBuyer()), message("Gizli söz")).andExpect(status().isOk());
        String count = "SELECT count(*) FROM audit_logs WHERE action = 'TEAM_CHAT_SEARCHED'";
        long before = jdbc.queryForObject(count, Long.class);
        String list = body(asAdmin(get(ADMIN)).andExpect(jsonPath("$.chats.content.length()").value(1)).andReturn());
        assertThat(list).doesNotContain("Gizli");
        assertThat(jdbc.queryForObject(count, Long.class)).isEqualTo(before);
        assertThat(body(asAdmin(get(ADMIN).param("q", "gizli")).andExpect(jsonPath("$.chats.content.length()").value(1))
                .andReturn())).doesNotContain("Gizli");
        assertThat(jdbc.queryForObject(count, Long.class)).isEqualTo(before + 1);
        assertThat(jdbc.queryForObject("SELECT details::text FROM audit_logs WHERE action = 'TEAM_CHAT_SEARCHED'"
                + " ORDER BY id DESC LIMIT 1", String.class)).doesNotContainIgnoringCase("gizli");
    }

    @Test
    void aGuestStartsOnlyAFewConversations() throws Exception {
        for (int i = 0; i < 5; i++) {
            start("203.0.113.73", "leyla@example.com").andExpect(status().isCreated());
        }
        start("203.0.113.73", "leyla@example.com").andExpect(status().isTooManyRequests());
    }

    @Test
    void aStoreIsNamedAndTheProductIsAttached() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        Product product = tx.execute(status -> data.publicProduct(data.approvedStore(data.merchant()), data.category(),
                data.fineness(Metal.GOLD), "500.00"));
        write(seller.token(), message(UUID.randomUUID(), "Bu nədir?", product.getSlug())).andExpect(status().isOk())
                .andExpect(jsonPath("$.writer").value("STORE"))
                .andExpect(jsonPath("$.messages[0].product.slug").value(product.getSlug()));
        write(seller.token(), message(UUID.randomUUID(), "Olmayan", "bele-mehsul-yoxdur")).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages[1].product").isEmpty());
        asAdmin(get(ADMIN).param("stores", "true").param("q", "olmayan"))
                .andExpect(jsonPath("$.chats.content.length()").value(1))
                .andExpect(jsonPath("$.chats.content[0].storeId").value(seller.storeId()));
        // Not a part of the product chat (#632).
        asAdmin(get("/api/v1/admin/chats/" + seller.storeId())).andExpect(status().isNotFound());
        asAdmin(get(CHAT)).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("team_chat.admin"));
    }

    @Test
    void theAdminsAreToldOnceAndCloseWhatIsDone() throws Exception {
        long buyer = newBuyer();
        // A code somebody sends all the same is never kept.
        write(buyer(buyer), message("SMS kodu 482193")).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages[0].text").value("SMS kodu ***"));
        write(buyer(buyer), message("İki")).andExpect(status().isOk());
        int chat = chatId();
        String notice = "$.content[?(@.kind == 'ADMIN_TEAM_CHAT')]";
        asAdmin(get("/api/v1/notifications")).andExpect(jsonPath(notice + ".count").value(2))
                .andExpect(jsonPath(notice + ".handled").value(false))
                .andExpect(jsonPath(notice + ".link").value("/admin/chats/team/" + chat));

        asAdmin(get(ADMIN + "/" + chat)).andExpect(jsonPath("$.messages.content.length()").value(2));
        asAdmin(json(put(ADMIN + "/" + chat + "/status"), "{\"open\": false}"))
                .andExpect(jsonPath("$.status").value("CLOSED")).andExpect(jsonPath("$.waiting").value(false));
        // Closed by mistake: nobody has answered yet, so it waits again.
        asAdmin(json(put(ADMIN + "/" + chat + "/status"), "{\"open\": true}"))
                .andExpect(jsonPath("$.status").value("OPEN")).andExpect(jsonPath("$.waiting").value(true));
        asAdmin(json(put(ADMIN + "/" + chat + "/status"), "{\"open\": false}")).andExpect(status().isOk());
        asAdmin(get("/api/v1/notifications")).andExpect(jsonPath(notice + ".handled").value(true));
        write(buyer(buyer), message("Üç")).andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.messages.length()").value(3));

        asAdmin(delete(ADMIN + "/" + chat)).andExpect(status().isNoContent());
        mvc.perform(get(CHAT).with(buyer(buyer))).andExpect(jsonPath("$.messages.length()").value(0));
        assertThat(jdbc.queryForList("SELECT action FROM audit_logs WHERE target_type = 'TEAM_CHAT' AND target_id = ?"
                + " ORDER BY id", String.class, String.valueOf(chat)))
                .containsExactly("TEAM_CHAT_VIEWED", "TEAM_CHAT_CLOSED", "TEAM_CHAT_REOPENED", "TEAM_CHAT_CLOSED",
                        "TEAM_CHAT_DELETED");
    }

    @Test
    void aGuestConversationGoesAYearAfterItsLastMessage() throws Exception {
        start("203.0.113.74", "leyla@example.com").andExpect(status().isCreated());
        write(buyer(newBuyer()), message("Hesabdan")).andExpect(status().isOk());
        assertThat(retention.deleteGuestChats()).isZero();
        jdbc.update("UPDATE team_chats SET last_at = now() - interval '366 days'");
        assertThat(retention.deleteGuestChats()).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM team_chats WHERE user_id IS NOT NULL", Long.class)).isOne();
    }
}
