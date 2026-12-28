package az.jeparla.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.web.servlet.ResultActions;

/** The seller chat on the server (#632): each seller reads only the own one, the admin reads all of them. */
@AuthIntegrationTest
class ChatApiTests extends MerchantApiTestBase {

    private static final String CHAT = "/api/v1/merchant/chat";
    private static final String ADMIN = "/api/v1/admin/chats";
    /** 10:00 in Baku. */
    private static final Instant MONDAY = Instant.parse("2026-12-07T06:00:00Z");
    /** 00:30 on Tuesday in Baku, still Monday in UTC. */
    private static final Instant TUESDAY = Instant.parse("2026-12-07T20:30:00Z");

    private long admin;

    @BeforeEach
    void anActiveAdmin() {
        admin = tx.execute(status -> data.admin().getId());
    }

    /** Other tests of this database count the active admins. */
    @AfterEach
    void noAdminLeft() {
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", admin);
    }

    private JwtRequestPostProcessor adminToken() {
        return jwt().jwt(token -> token.subject(String.valueOf(admin)))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"));
    }

    private static String said(UUID id, Instant at, String text) {
        return "{\"id\": \"%s\", \"at\": \"%s\", \"from\": \"SELLER\", \"content\": {\"text\": \"%s\"}}"
                .formatted(id, at, text);
    }

    private static String said(Instant at, String text) {
        return said(UUID.randomUUID(), at, text);
    }

    private static String bot(Instant at, String content) {
        return "{\"id\": \"%s\", \"at\": \"%s\", \"from\": \"BOT\", \"content\": %s}"
                .formatted(UUID.randomUUID(), at, content);
    }

    private static String request(long storeId, UUID device, long base, List<String> messages, String state,
            String stop) {
        return "{\"storeId\": %d, \"device\": \"%s\", \"baseVersion\": %d, \"messages\": [%s], \"state\": %s, \"stop\": %s}"
                .formatted(storeId, device, base, String.join(",", messages), state, stop);
    }

    private ResultActions sync(Seller seller, String request) throws Exception {
        return mvc.perform(json(post(CHAT + "/sync"), request).with(seller.token()));
    }

    private void write(Seller seller, String... messages) throws Exception {
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, List.of(messages), "null", "null"))
                .andExpect(status().isOk());
    }

    @Test
    void eachSellerReadsOnlyTheOwnChat() throws Exception {
        Seller one = seller(SellerKind.PRECIOUS, false);
        Seller two = seller(SellerKind.PRECIOUS, false);
        write(one, said(MONDAY, "birincinin üzüyü"));
        String own = body(mvc.perform(get(CHAT).with(one.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.length()").value(1))
                .andExpect(jsonPath("$.messages[0].content.text").value("birincinin üzüyü")).andReturn());
        int seq = JsonPath.read(own, "$.messages[0].seq");

        mvc.perform(get(CHAT).with(two.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(0))
                .andExpect(jsonPath("$.messages.length()").value(0));
        mvc.perform(get(CHAT + "/messages").param("before", String.valueOf(seq)).with(two.token()))
                .andExpect(status().isNotFound());
        // A browser that still holds the first seller's chat cannot put it into the second one's.
        sync(two, request(one.storeId(), UUID.randomUUID(), 0, List.of(said(MONDAY, "x")), "{}", "null"))
                .andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM chat_messages WHERE store_id = ?", Long.class,
                two.storeId())).isZero();
    }

    @Test
    void onlySellersWriteAndOnlyAdminsReadAll() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        write(seller, said(MONDAY, "salam"));
        for (String path : List.of(ADMIN, ADMIN + "/without-store", ADMIN + "/" + seller.storeId())) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized());
            mvc.perform(get(path).with(seller.token())).andExpect(status().isForbidden());
            mvc.perform(get(path).with(buyer(newBuyer()))).andExpect(status().isForbidden());
            mvc.perform(get(path).with(adminToken())).andExpect(status().isOk());
        }
        mvc.perform(get(CHAT)).andExpect(status().isUnauthorized());
        mvc.perform(get(CHAT).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(get(CHAT).with(adminToken())).andExpect(status().isForbidden());
        // An account without a store has no chat yet.
        mvc.perform(get(CHAT).with(merchant(newMerchant()))).andExpect(status().isNotFound());
    }

    @Test
    void aRepeatedMessageIsWrittenOnce() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        UUID id = UUID.randomUUID();
        write(seller, said(id, MONDAY, "üzük"));
        write(seller, said(id, MONDAY, "üzük"), said(MONDAY.plusSeconds(1), "450 azn"));
        mvc.perform(get(CHAT).with(seller.token())).andExpect(jsonPath("$.messages.length()").value(2))
                .andExpect(jsonPath("$.messages[0].id").value(id.toString()));
    }

    @Test
    void opensWithTheLastDayInBakuAndLoadsTheRestInParts() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String[] monday = new String[50];
        for (int i = 0; i < monday.length; i++) {
            monday[i] = said(MONDAY.plusSeconds(i), "bazar ertəsi " + i);
        }
        write(seller, monday);
        write(seller, said(MONDAY.minusSeconds(60), "ən birinci"), said(TUESDAY, "çərşənbə axşamı"),
                bot(TUESDAY.plusSeconds(1), "{\"say\": \"ask.price\"}"),
                // News that came later does not make a new day.
                bot(TUESDAY.plus(Duration.ofDays(2)), "{\"news\": {\"state\": \"waiting\"}}"));

        String day = body(mvc.perform(get(CHAT).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.length()").value(3))
                .andExpect(jsonPath("$.messages[0].content.text").value("çərşənbə axşamı"))
                .andExpect(jsonPath("$.hasOlder").value(true)).andReturn());
        String older = body(mvc.perform(get(CHAT + "/messages")
                        .param("before", String.valueOf((int) JsonPath.read(day, "$.messages[0].seq")))
                        .with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.length()").value(50))
                .andExpect(jsonPath("$.messages[49].content.text").value("bazar ertəsi 49"))
                .andExpect(jsonPath("$.hasOlder").value(true)).andReturn());
        mvc.perform(get(CHAT + "/messages")
                        .param("before", String.valueOf((int) JsonPath.read(older, "$.messages[0].seq")))
                        .with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.length()").value(1))
                .andExpect(jsonPath("$.messages[0].content.text").value("ən birinci"))
                .andExpect(jsonPath("$.hasOlder").value(false));
    }

    @Test
    void aStateOfAnOlderVersionDoesNotReplaceAnotherDevice() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        UUID phone = UUID.randomUUID();
        UUID laptop = UUID.randomUUID();
        String stop = "{\"at\": \"2026-12-07T06:00:00Z\", \"sent\": 0, \"open\": [{\"name\": \"Üzük\", \"missing\": [\"price\"]}]}";
        sync(seller, request(seller.storeId(), phone, 0, List.of(said(MONDAY, "a")), "{\"n\": 1}", stop))
                .andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.stored").value(true));
        // The laptop opened before that: its state is not taken, its message is.
        sync(seller, request(seller.storeId(), laptop, 0, List.of(said(MONDAY.plusSeconds(1), "b")), "{\"n\": 2}",
                "null")).andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.stored").value(false));
        mvc.perform(get(CHAT).with(seller.token())).andExpect(jsonPath("$.state.n").value(1))
                .andExpect(jsonPath("$.messages.length()").value(2));
        // After reading it again.
        sync(seller, request(seller.storeId(), laptop, 1, List.of(), "{\"n\": 3}", "null"))
                .andExpect(jsonPath("$.version").value(2)).andExpect(jsonPath("$.stored").value(true));
        // The answer to the laptop's save was lost: its own save is no conflict.
        sync(seller, request(seller.storeId(), laptop, 1, List.of(), "{\"n\": 4}", "null"))
                .andExpect(jsonPath("$.version").value(3)).andExpect(jsonPath("$.stored").value(true));
    }

    @Test
    void refusesWhatIsNoMessageAndNeverKeepsLongNumbersOrAFutureTime() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String password = "{\"id\": \"%s\", \"at\": \"%s\", \"from\": \"SELLER\", \"content\": {\"password\": \"x\"}}"
                .formatted(UUID.randomUUID(), MONDAY);
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, List.of(said(MONDAY, "a"), password), "null",
                "null")).andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM chat_messages WHERE store_id = ?", Long.class,
                seller.storeId())).as("all or nothing").isZero();

        write(seller, said(Instant.now().plus(Duration.ofDays(300)), "tel 050 123 45 67"));
        assertThat(jdbc.queryForObject("SELECT content ->> 'text' FROM chat_messages WHERE store_id = ?",
                String.class, seller.storeId())).isEqualTo("tel ***");
        assertThat(jdbc.queryForObject("SELECT written_at <= now() + interval '1 minute' FROM chat_messages"
                + " WHERE store_id = ?", Boolean.class, seller.storeId())).isTrue();
    }

    /** Every kind of message the browser sends (frontend: toKept in log.ts), with the summary of an unfinished product. */
    @Test
    void aNormalChatIsSavedAndComesBackAfterAReload() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String question = "{\"say\": \"ask.photoOf\", \"params\": {\"name\": \"Üzük\"}}";
        String stop = "{\"at\": \"2026-12-07T06:00:00.000Z\", \"sent\": 1, \"open\": [{\"name\": \"Üzük\","
                + " \"missing\": [\"photo\", \"price\"], \"photo\": \"p1\"}, {\"name\": \"\", \"missing\": []}],"
                + " \"question\": " + question + "}";
        List<String> said = List.of(question,
                "{\"say\": \"photo.refused\", \"params\": {\"reason\": \"x\"}, \"photo\": \"p1\"}",
                "{\"card\": \"i1\", \"values\": {\"category\": \"rings\", \"kind\": \"PRECIOUS\", \"metal\": \"GOLD\","
                        + " \"material\": \"\", \"fineness\": \"585\", \"weight\": \"3.2\", \"price\": \"\", \"name\": \"Üzük\","
                        + " \"size\": \"\", \"description\": \"\"}, \"photos\": [\"p1\"]}",
                "{\"list\": {\"ready\": 1, \"rest\": 1}}",
                "{\"closing\": {\"count\": 1, \"documents\": true, \"left\": 1}}",
                "{\"news\": {\"state\": \"partly\", \"approved\": 1, \"waiting\": 0, \"returned\": 1}}",
                "{\"resume\": " + stop + "}");
        List<String> messages = new ArrayList<>(List.of(said(MONDAY, "Qızıl üzük 585, 3,2 q")));
        for (String content : said) {
            messages.add(bot(MONDAY.plusSeconds(messages.size()), content));
        }
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, messages,
                "{\"version\": 1, \"items\": [], \"photos\": {}}", stop)).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.stored").value(true));

        ResultActions opened = mvc.perform(get(CHAT).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1)).andExpect(jsonPath("$.state.version").value(1))
                .andExpect(jsonPath("$.messages.length()").value(messages.size()))
                .andExpect(jsonPath("$.messages[0].content.text").value("Qızıl üzük 585, 3,2 q"));
        for (int i = 0; i < said.size(); i++) {
            opened.andExpect(jsonPath("$.messages[" + (i + 1) + "].content")
                    .value((Object) JsonPath.read(said.get(i), "$")));
        }
        mvc.perform(get(ADMIN + "/" + seller.storeId()).with(adminToken())).andExpect(status().isOk())
                .andExpect(jsonPath("$.chat.stop.open.length()").value(2))
                .andExpect(jsonPath("$.chat.stop.question.say").value("ask.photoOf"));
    }

    @Test
    void whatThePagesCannotDrawIsRefused() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        List<String> messages = List.of(said(MONDAY, "a"));
        for (String stop : List.of("{\"open\": [null]}",
                "{\"at\": \"2026-12-07T06:00:00Z\", \"sent\": 0, \"open\": [{\"name\": {}, \"missing\": []}]}")) {
            sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, messages, "{}", stop))
                    .andExpect(status().isBadRequest());
        }
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0,
                List.of(said(Instant.parse("-4000-01-01T00:00:00Z"), "a")), "null", "null"))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM chat_messages WHERE store_id = ?", Long.class,
                seller.storeId())).isZero();
    }

    @Test
    void aDayHasALimit() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        jdbc.update("""
                INSERT INTO chat_messages (store_id, client_id, sender, content, written_at)
                SELECT ?, gen_random_uuid(), 'SELLER', '{"text": "a"}'::jsonb, now() FROM generate_series(1, 3000)
                """, seller.storeId());
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, List.of(said(MONDAY, "a")), "null", "null"))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void aBlockedStoreReadsButDoesNotWrite() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        write(seller, said(MONDAY, "salam"));
        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", seller.storeId());
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, List.of(said(MONDAY, "b")), "null", "null"))
                .andExpect(status().isForbidden());
        mvc.perform(get(CHAT).with(seller.token())).andExpect(jsonPath("$.messages.length()").value(1));
    }

    @Test
    void theAdminSeesEveryDayWithTheSummaryAndTheOpeningIsAudited() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String word = "sedef" + UUID.randomUUID().toString().substring(0, 6);
        String stop = "{\"at\": \"2026-12-07T20:30:00Z\", \"sent\": 2, \"open\": [{\"name\": \"Üzük\", \"missing\": [\"price\"]}]}";
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, List.of(said(MONDAY, word),
                bot(MONDAY.plusSeconds(1), "{\"closing\": {\"count\": 2, \"documents\": false}}"),
                said(TUESDAY, "yeni üzük")), "{\"photos\": {}}", stop)).andExpect(status().isOk());

        mvc.perform(get(ADMIN).param("q", word.toUpperCase(java.util.Locale.ROOT)).with(adminToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].storeId").value(seller.storeId()))
                .andExpect(jsonPath("$.content[0].lastText").value("yeni üzük"))
                .andExpect(jsonPath("$.content[0].sent").value(2))
                .andExpect(jsonPath("$.content[0].unfinished").value(1))
                .andExpect(jsonPath("$.content[0].stop.open[0].name").value("Üzük"));
        mvc.perform(get(ADMIN).param("q", "%").with(adminToken())).andExpect(jsonPath("$.totalElements").value(0));

        mvc.perform(get(ADMIN + "/" + seller.storeId()).with(adminToken())).andExpect(status().isOk())
                .andExpect(jsonPath("$.messages.totalElements").value(3))
                .andExpect(jsonPath("$.messages.content[0].content.text").value(word))
                .andExpect(jsonPath("$.messages.content[2].content.text").value("yeni üzük"))
                .andExpect(jsonPath("$.chat.stop.sent").value(2));
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM audit_logs WHERE action = 'CHAT_VIEWED' AND actor_id = ? AND target_id = ?",
                Long.class, admin, String.valueOf(seller.storeId()))).isEqualTo(1);

        Seller silent = seller(SellerKind.PRECIOUS, false);
        mvc.perform(get(ADMIN + "/" + silent.storeId()).with(adminToken())).andExpect(status().isNotFound());
    }

    @Test
    void aStateCannotShowThePhotoOfAnotherStore() throws Exception {
        Seller owner = seller(SellerKind.PRECIOUS, false);
        Seller other = seller(SellerKind.PRECIOUS, false);
        byte[] png = png(800, 1000);
        String key = JsonPath.read(body(mvc.perform(json(post("/api/v1/merchant/drafts/uploads"),
                        "{\"kind\": \"PHOTO\", \"contentType\": \"image/png\", \"sizeBytes\": " + png.length + "}")
                .with(owner.token())).andExpect(status().isOk()).andReturn()), "$.key");
        storage.put(key, png, "image/png");
        long draft = id(mvc.perform(json(post("/api/v1/merchant/drafts"),
                "{\"key\": \"" + key + "\", \"kind\": \"PHOTO\"}").with(owner.token())).andReturn());

        String state = "{\"photos\": {\"p1\": {\"draftId\": " + draft + "}}}";
        String photo = "{\"id\": \"%s\", \"at\": \"%s\", \"from\": \"SELLER\", \"content\": {\"photos\": [\"p1\"]}}";
        for (Seller seller : List.of(owner, other)) {
            sync(seller, request(seller.storeId(), UUID.randomUUID(), 0,
                    List.of(photo.formatted(UUID.randomUUID(), MONDAY)), state, "null")).andExpect(status().isOk());
        }
        mvc.perform(get(ADMIN + "/" + owner.storeId()).with(adminToken()))
                .andExpect(jsonPath("$.photos.p1").isNotEmpty());
        mvc.perform(get(ADMIN + "/" + other.storeId()).with(adminToken())).andExpect(jsonPath("$.photos.p1")
                .doesNotExist());
    }

    @Test
    void sellersWithoutAStoreAreListedApart() throws Exception {
        long waiting = newMerchant();
        Seller seller = seller(SellerKind.PRECIOUS, false);
        String page = body(mvc.perform(get(ADMIN + "/without-store").param("size", "200").with(adminToken()))
                .andExpect(status().isOk()).andReturn());
        List<Integer> ids = JsonPath.read(page, "$.content[*].userId");
        assertThat(ids).contains((int) waiting).doesNotContain((int) seller.userId());
    }

    @Test
    void theChatGoesWithTheStore() throws Exception {
        Seller seller = seller(SellerKind.PRECIOUS, false);
        sync(seller, request(seller.storeId(), UUID.randomUUID(), 0, List.of(said(MONDAY, "a")), "{}", "null"))
                .andExpect(status().isOk());
        jdbc.update("DELETE FROM stores WHERE id = ?", seller.storeId());
        assertThat(jdbc.queryForObject("SELECT (SELECT count(*) FROM chat_messages WHERE store_id = ?)"
                + " + (SELECT count(*) FROM chat_states WHERE store_id = ?)", Long.class, seller.storeId(),
                seller.storeId())).isZero();
    }
}
