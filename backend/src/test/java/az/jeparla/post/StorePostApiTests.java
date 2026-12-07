package az.jeparla.post;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.merchant.MerchantApiTestBase;
import az.jeparla.store.SellerKind;
import az.jeparla.support.AuthIntegrationTest;
import az.jeparla.support.TestVideos;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

/**
 * Store posts (#349): presigned uploads into the private staging area, the check of every staged file (type, size,
 * duration, photo count, photos or one video), publication, the public profile list with pagination, photo order,
 * deletion with the files, the quotas of a store, ownership (another seller's post is 403) and the Instagram field.
 */
@AuthIntegrationTest
class StorePostApiTests extends MerchantApiTestBase {

    private static final String POSTS = "/api/v1/merchant/store/posts";
    private static final String UPLOADS = POSTS + "/uploads";

    @Autowired
    private StorePostProperties properties;

    // ------------------------------------------------------------------ uploads

    @Test
    void uploadsAreLimitedToPhotosOfFifteenAndMp4VideosOfThirtyMegabytes() throws Exception {
        Seller seller = seller(SellerKind.FASHION, false);
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"image/jpeg\", \"sizeBytes\": 5000}").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.method").value("PUT"))
                .andExpect(jsonPath("$.maxBytes").value(15 * 1024 * 1024))
                .andExpect(jsonPath("$.key").value(Matchers.matchesPattern(
                        "stores/" + seller.storeId() + "/posts/[0-9a-f-]{36}\\.jpg")));
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"video/mp4\", \"sizeBytes\": 5000}").with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.maxBytes").value(30 * 1024 * 1024))
                .andExpect(jsonPath("$.key").value(Matchers.endsWith(".mp4")));
        for (String type : new String[] {"video/webm", "video/quicktime", "image/gif"}) {
            mvc.perform(json(post(UPLOADS), "{\"contentType\": \"%s\", \"sizeBytes\": 5000}".formatted(type))
                            .with(seller.token()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("merchant.post_media_type"));
        }
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"image/png\", \"sizeBytes\": 15728641}")
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_photo_size"));
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"video/mp4\", \"sizeBytes\": 31457281}")
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_video_size"))
                .andExpect(jsonPath("$.detail").value("Video 30 MB-dan böyük ola bilməz."));
        // A buyer has no store posts; nobody signed in is 401.
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"image/jpeg\", \"sizeBytes\": 5000}")
                .with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"image/jpeg\", \"sizeBytes\": 5000}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void openVideoUploadsAreLimited() throws Exception {
        Seller seller = seller(SellerKind.FASHION, false);
        for (int i = 0; i < MerchantPostService.MAX_OPEN_VIDEO_UPLOADS; i++) {
            upload(seller, "video/mp4", 5000);
        }
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"video/mp4\", \"sizeBytes\": 5000}").with(seller.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.post_upload_limit"));
    }

    // ------------------------------------------------------------------ photo posts

    @Test
    void aPhotoPostIsPublishedOrderedListedPublicallyAndDeletedWithItsFiles() throws Exception {
        Seller seller = seller(SellerKind.FASHION, true);
        String first = stagedPng(seller, 1080, 1350);
        String second = stagedPng(seller, 1080, 1080);
        String third = stagedPng(seller, 800, 1000);
        // Uploaded but not published: private.
        assertThat(storage.contains(first)).isFalse();
        String body = """
                {"keys": ["%s", "%s", "%s"], "caption": "  Yeni payız kolleksiyası  "}
                """.formatted(first, second, third);
        MvcResult created = mvc.perform(json(post(POSTS), body).with(seller.token()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.mediaType").value("PHOTO"))
                .andExpect(jsonPath("$.caption").value("Yeni payız kolleksiyası"))
                .andExpect(jsonPath("$.aiGenerated").value(false))
                .andExpect(jsonPath("$.media.length()").value(3))
                .andExpect(jsonPath("$.media[0].url").value(Matchers.endsWith(first)))
                .andExpect(jsonPath("$.media[0].width").value(1080))
                .andExpect(jsonPath("$.media[0].height").value(1350))
                .andExpect(jsonPath("$.media[0].contentType").value("image/png"))
                .andExpect(jsonPath("$.media[0].durationMs").doesNotExist())
                .andReturn();
        long postId = id(created);
        for (String key : List.of(first, second, third)) {
            assertThat(storage.contains(key)).isTrue();
            assertThat(storage.isStaged(key)).isFalse();
        }
        // A double submit is the same post.
        mvc.perform(json(post(POSTS), body).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(postId));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_posts WHERE store_id = ?", Integer.class,
                seller.storeId())).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_logs WHERE action = 'STORE_POST_ADDED'"
                + " AND target_id = ?", Integer.class, String.valueOf(seller.storeId()))).isEqualTo(1);

        // Reorder: the third photo first.
        List<Integer> mediaIds = JsonPath.read(body(created), "$.media[*].id");
        String order = "{\"mediaIds\": [%d, %d, %d]}".formatted(mediaIds.get(2), mediaIds.get(0), mediaIds.get(1));
        mvc.perform(json(put(POSTS + "/" + postId + "/media/order"), order).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.media[0].url").value(Matchers.endsWith(third)))
                .andExpect(jsonPath("$.media[1].url").value(Matchers.endsWith(first)));
        String partial = "{\"mediaIds\": [%d, %d]}".formatted(mediaIds.get(0), mediaIds.get(1));
        String twice = "{\"mediaIds\": [%d, %d, %d]}".formatted(mediaIds.get(0), mediaIds.get(0), mediaIds.get(1));
        for (String bad : List.of(partial, twice, "{\"mediaIds\": [1, 2, 3]}")) {
            mvc.perform(json(put(POSTS + "/" + postId + "/media/order"), bad).with(seller.token()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("merchant.post_order"));
        }

        // The cabinet and the public profile list it.
        mvc.perform(get(POSTS).with(seller.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(postId));
        String slug = slug(seller);
        mvc.perform(get("/api/v1/stores/" + slug + "/posts")).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].media[0].url").value(Matchers.endsWith(third)));

        mvc.perform(delete(POSTS + "/" + postId).with(seller.token())).andExpect(status().isNoContent());
        for (String key : List.of(first, second, third)) {
            assertThat(storage.contains(key)).isFalse();
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_post_media m JOIN store_posts p ON p.id = m.post_id"
                + " WHERE p.store_id = ?", Integer.class, seller.storeId())).isZero();
        mvc.perform(delete(POSTS + "/" + postId).with(seller.token())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/stores/" + slug + "/posts")).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void thePublicListIsPagedNewestFirstAndOnlyForApprovedStores() throws Exception {
        Seller seller = seller(SellerKind.FASHION, true);
        List<Long> ids = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            ids.add(id(mvc.perform(json(post(POSTS), "{\"keys\": [\"%s\"], \"caption\": \"Post %d\"}"
                    .formatted(stagedPng(seller, 600, 600), i)).with(seller.token()))
                    .andExpect(status().isCreated()).andReturn()));
        }
        String slug = slug(seller);
        mvc.perform(get("/api/v1/stores/" + slug + "/posts").param("size", "2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.content.length()").value(2))
                .andExpect(jsonPath("$.content[0].id").value(ids.get(2)))
                .andExpect(jsonPath("$.content[1].id").value(ids.get(1)));
        mvc.perform(get("/api/v1/stores/" + slug + "/posts").param("size", "2").param("page", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].id").value(ids.get(0)));
        mvc.perform(get("/api/v1/stores/" + slug + "/posts").param("size", "49")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/stores/" + slug + "/posts").param("page", "-1")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/stores/no-such-store/posts")).andExpect(status().isNotFound());

        // A store that is not approved has no public posts.
        Seller pending = seller(SellerKind.FASHION, false);
        mvc.perform(json(post(POSTS), "{\"keys\": [\"%s\"]}".formatted(stagedPng(pending, 600, 600)))
                .with(pending.token())).andExpect(status().isCreated());
        mvc.perform(get("/api/v1/stores/" + slug(pending) + "/posts")).andExpect(status().isNotFound());
    }

    @Test
    void aPostHasAtMostTenPhotosAndNeverPhotosWithAVideo() throws Exception {
        Seller seller = seller(SellerKind.FASHION, false);
        List<String> eleven = new ArrayList<>();
        for (int i = 0; i < 11; i++) {
            eleven.add(fakeKey(seller, "jpg"));
        }
        mvc.perform(json(post(POSTS), keysJson(eleven)).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_photo_limit"));
        mvc.perform(json(post(POSTS), keysJson(List.of(fakeKey(seller, "jpg"), fakeKey(seller, "mp4"))))
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_media_mix"));
        mvc.perform(json(post(POSTS), keysJson(List.of(fakeKey(seller, "mp4"), fakeKey(seller, "mp4"))))
                        .with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_media_mix"));
        mvc.perform(json(post(POSTS), "{\"keys\": [\"%s\"], \"posterKey\": \"%s\"}"
                        .formatted(fakeKey(seller, "jpg"), fakeKey(seller, "jpg"))).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_poster"));
        mvc.perform(json(post(POSTS), "{\"keys\": []}").with(seller.token())).andExpect(status().isBadRequest());
        // A key that was never uploaded, and a caption over 300 characters.
        mvc.perform(json(post(POSTS), keysJson(List.of(fakeKey(seller, "jpg")))).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_media_missing"));
        mvc.perform(json(post(POSTS), "{\"keys\": [\"%s\"], \"caption\": \"%s\"}"
                        .formatted(stagedPng(seller, 600, 600), "x".repeat(301))).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[*].field", Matchers.contains("caption")));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_posts WHERE store_id = ?", Integer.class,
                seller.storeId())).isZero();
    }

    // ------------------------------------------------------------------ video posts

    @Test
    void aVideoPostOfFifteenToSixtySecondsIsPublishedWithItsPoster() throws Exception {
        Seller seller = seller(SellerKind.FASHION, true);
        byte[] mp4 = TestVideos.mp4("mp42", "avc1", 30_000, 1080, 1920, true);
        String video = upload(seller, "video/mp4", mp4.length);
        storage.put(video, mp4, "video/mp4");
        String poster = stagedPng(seller, 1080, 1920);
        mvc.perform(json(post(POSTS), "{\"keys\": [\"%s\"], \"posterKey\": \"%s\", \"aiGenerated\": true}"
                        .formatted(video, poster)).with(seller.token()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.mediaType").value("VIDEO"))
                .andExpect(jsonPath("$.caption").doesNotExist())
                .andExpect(jsonPath("$.aiGenerated").value(true))
                .andExpect(jsonPath("$.media.length()").value(1))
                .andExpect(jsonPath("$.media[0].contentType").value("video/mp4"))
                .andExpect(jsonPath("$.media[0].durationMs").value(30_000))
                .andExpect(jsonPath("$.media[0].width").value(1080))
                .andExpect(jsonPath("$.media[0].height").value(1920))
                .andExpect(jsonPath("$.media[0].url").value(Matchers.endsWith(video)))
                .andExpect(jsonPath("$.media[0].posterUrl").value(Matchers.endsWith(poster)));
        assertThat(storage.contains(video)).isTrue();
        assertThat(storage.contains(poster)).isTrue();
        long postId = jdbc.queryForObject("SELECT id FROM store_posts WHERE store_id = ?", Long.class,
                seller.storeId());
        mvc.perform(delete(POSTS + "/" + postId).with(seller.token())).andExpect(status().isNoContent());
        assertThat(storage.contains(video)).isFalse();
        assertThat(storage.contains(poster)).isFalse();
    }

    @Test
    void aVideoThatBreaksTheRulesIsRefusedAndDeleted() throws Exception {
        Seller seller = seller(SellerKind.FASHION, false);
        record Refused(byte[] file, String code) {
        }
        Refused[] refused = {
                // Shorter than 15 s or longer than 60 s (with half a second of header slack), or no duration.
                new Refused(TestVideos.mp4(14_499, 1080, 1920), "merchant.post_video_duration"),
                new Refused(TestVideos.mp4(60_501, 1080, 1920), "merchant.post_video_duration"),
                new Refused(TestVideos.mp4(0, 1080, 1920), "merchant.post_video_duration"),
                // HEVC, QuickTime, WebM under an .mp4 key, and no video at all.
                new Refused(TestVideos.mp4("isom", "hvc1", 20_000, 1080, 1920, false), "merchant.post_media_type"),
                new Refused(TestVideos.mp4("qt  ", "avc1", 20_000, 1080, 1920, false), "merchant.post_media_type"),
                new Refused(TestVideos.webm(20_000, 1080, 1920), "merchant.post_media_type"),
                new Refused("<html></html>".getBytes(StandardCharsets.UTF_8), "merchant.post_media_type"),
        };
        for (Refused r : refused) {
            // More refusals than open uploads are allowed: a refused upload frees its place.
            String key = upload(seller, "video/mp4", r.file().length);
            storage.put(key, r.file(), "video/mp4");
            mvc.perform(json(post(POSTS), keysJson(List.of(key))).with(seller.token()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value(r.code()));
            assertThat(storage.isStaged(key)).isFalse();
            assertThat(storage.contains(key)).isFalse();
        }
        // Stored larger than 30 MB, whatever the presign said.
        String key = upload(seller, "video/mp4", 1000);
        byte[] small = TestVideos.mp4(20_000, 1080, 1920);
        byte[] large = new byte[30 * 1024 * 1024 + 1];
        System.arraycopy(small, 0, large, 0, small.length);
        storage.put(key, large, "video/mp4");
        mvc.perform(json(post(POSTS), keysJson(List.of(key))).with(seller.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_video_size"));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_posts WHERE store_id = ?", Integer.class,
                seller.storeId())).isZero();
    }

    // ------------------------------------------------------------------ quotas

    @Test
    void aStoreHasAtMostItsQuotaOfPostsAndVideoPosts() throws Exception {
        Seller seller = seller(SellerKind.FASHION, false);
        for (int i = 0; i < properties.maxVideosPerStore(); i++) {
            insertPost(seller, "VIDEO");
        }
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"video/mp4\", \"sizeBytes\": 5000}").with(seller.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.post_video_quota"));
        // Photos still fit.
        upload(seller, "image/jpeg", 5000);
        for (int i = properties.maxVideosPerStore(); i < properties.maxPerStore(); i++) {
            insertPost(seller, "PHOTO");
        }
        mvc.perform(json(post(UPLOADS), "{\"contentType\": \"image/jpeg\", \"sizeBytes\": 5000}").with(seller.token()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("merchant.post_quota"));
    }

    // ------------------------------------------------------------------ ownership

    @Test
    void onlyTheOwnerOfTheStoreChangesItsPosts() throws Exception {
        Seller owner = seller(SellerKind.FASHION, true);
        Seller other = seller(SellerKind.FASHION, true);
        String key = stagedPng(owner, 600, 600);
        MvcResult created = mvc.perform(json(post(POSTS), keysJson(List.of(key))).with(owner.token()))
                .andExpect(status().isCreated()).andReturn();
        long postId = id(created);
        int mediaId = JsonPath.read(body(created), "$.media[0].id");

        // Another seller: 403 on delete and reorder, and the post is still there with its file.
        mvc.perform(delete(POSTS + "/" + postId).with(other.token())).andExpect(status().isForbidden());
        mvc.perform(json(put(POSTS + "/" + postId + "/media/order"), "{\"mediaIds\": [%d]}".formatted(mediaId))
                .with(other.token())).andExpect(status().isForbidden());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM store_posts WHERE id = ?", Integer.class, postId))
                .isEqualTo(1);
        assertThat(storage.contains(key)).isTrue();
        // Nor can it list them as its own, or publish a file of the owner's store.
        mvc.perform(get(POSTS).with(other.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        String ownersUpload = stagedPng(owner, 600, 600);
        mvc.perform(json(post(POSTS), keysJson(List.of(ownersUpload))).with(other.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_media_key"));
        // The owner's double submit key is not another store's post either.
        mvc.perform(json(post(POSTS), keysJson(List.of(key))).with(other.token()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("merchant.post_media_key"));

        // A buyer and an anonymous visitor cannot change posts at all.
        mvc.perform(delete(POSTS + "/" + postId).with(buyer(newBuyer()))).andExpect(status().isForbidden());
        mvc.perform(delete(POSTS + "/" + postId)).andExpect(status().isUnauthorized());

        // A blocked store is read-only.
        jdbc.update("UPDATE stores SET status = 'BLOCKED' WHERE id = ?", owner.storeId());
        mvc.perform(delete(POSTS + "/" + postId).with(owner.token())).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("merchant.store_blocked"));
        jdbc.update("UPDATE stores SET status = 'APPROVED' WHERE id = ?", owner.storeId());
        mvc.perform(delete(POSTS + "/" + postId).with(owner.token())).andExpect(status().isNoContent());
        assertThat(storage.contains(key)).isFalse();
    }

    // ------------------------------------------------------------------ Instagram

    @Test
    void theInstagramOfTheStoreIsAHandleOrAProfileLinkAndShownAsTheHandle() throws Exception {
        Seller seller = seller(SellerKind.FASHION, true);
        String slug = slug(seller);
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").doesNotExist());
        mvc.perform(json(put("/api/v1/merchant/store"), profile("\"https://www.instagram.com/ayzer.zergerlik/?igsh=x\""))
                        .with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").value("ayzer.zergerlik"));
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").value("ayzer.zergerlik"));
        // Absent keeps it.
        mvc.perform(json(put("/api/v1/merchant/store"), profile(null)).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").value("ayzer.zergerlik"));
        mvc.perform(json(put("/api/v1/merchant/store"), profile("\"@ayzer_2\"")).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").value("ayzer_2"));
        for (String bad : List.of("\"ayzer\"", "\"https://www.facebook.com/ayzer\"", "\"https://instagram.com/p/abc/\"",
                "\"@a..b\"", "\"javascript:alert(1)\"")) {
            mvc.perform(json(put("/api/v1/merchant/store"), profile(bad)).with(seller.token()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("merchant.instagram_invalid"));
        }
        assertThat(jdbc.queryForObject("SELECT instagram FROM stores WHERE id = ?", String.class, seller.storeId()))
                .isEqualTo("ayzer_2");
        // Empty clears it.
        mvc.perform(json(put("/api/v1/merchant/store"), profile("\"\"")).with(seller.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").value(""));
        mvc.perform(get("/api/v1/stores/" + slug)).andExpect(status().isOk())
                .andExpect(jsonPath("$.instagram").doesNotExist());
    }

    // ------------------------------------------------------------------ helpers

    /** Asks for an upload URL; returns the key the API chose. */
    private String upload(Seller seller, String contentType, long sizeBytes) throws Exception {
        MvcResult result = mvc.perform(json(post(UPLOADS),
                "{\"contentType\": \"%s\", \"sizeBytes\": %d}".formatted(contentType, sizeBytes))
                .with(seller.token())).andExpect(status().isOk()).andReturn();
        return JsonPath.read(body(result), "$.key");
    }

    /** An uploaded PNG in the staging area (the browser's PUT), not yet published. */
    private String stagedPng(Seller seller, int width, int height) throws Exception {
        byte[] png = png(width, height);
        String key = upload(seller, "image/png", png.length);
        storage.put(key, png, "image/png");
        return key;
    }

    /** A key of the seller's post namespace that no upload issued. */
    private static String fakeKey(Seller seller, String extension) {
        return "stores/" + seller.storeId() + "/posts/" + UUID.randomUUID() + "." + extension;
    }

    private static String keysJson(List<String> keys) {
        return "{\"keys\": [" + String.join(", ", keys.stream().map(k -> "\"" + k + "\"").toList()) + "]}";
    }

    private void insertPost(Seller seller, String mediaType) {
        jdbc.update("INSERT INTO store_posts (store_id, media_type) VALUES (?, ?)", seller.storeId(), mediaType);
    }

    private String slug(Seller seller) {
        return jdbc.queryForObject("SELECT slug FROM stores WHERE id = ?", String.class, seller.storeId());
    }

    /** The store profile as the cabinet sends it, with {@code instagram} (a JSON value) or without it. */
    private static String profile(String instagram) {
        return """
                {"name": "Test Zərgər", "whatsapp": "+994 55 765 43 21", "city": "Bakı", "address": "Nizami küçəsi 10",
                 "social": "", "description": "", "openingHours": "", "sellerKind": "FASHION"%s}
                """.formatted(instagram == null ? "" : ", \"instagram\": " + instagram);
    }
}
