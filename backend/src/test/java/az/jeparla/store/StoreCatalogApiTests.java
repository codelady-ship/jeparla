package az.jeparla.store;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import az.jeparla.support.CatalogApiTest;
import az.jeparla.support.TestData;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

/** {@code GET /api/v1/stores}, {@code /stores/{slug}} and {@code /stores/{slug}/products} on the demo seed. */
@CatalogApiTest
class StoreCatalogApiTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private TestData data;

    @Autowired
    private EntityManager em;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void listsApprovedStoresOldestFirstWithTheirProductCounts() throws Exception {
        Store pending = data.store(data.merchant());
        em.flush();

        mvc.perform(get("/api/v1/stores"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(6)))
                .andExpect(jsonPath("$[0].slug").value("ayzer-zerger"))
                .andExpect(jsonPath("$[*].productCount", everyItem(is(10))))
                .andExpect(jsonPath("$[5].verification.seller").value("PENDING"))
                .andExpect(jsonPath("$[5].verification.expertise").value("NONE"))
                .andExpect(jsonPath("$[0].logoUrl").isEmpty())
                .andExpect(jsonPath("$[0].sellerKind").value("PRECIOUS"))
                .andExpect(jsonPath("$[5].sellerKind").value("MIXED"));
        mvc.perform(get("/api/v1/stores/" + pending.getSlug())).andExpect(status().isNotFound());
    }

    @Test
    void filtersByCityAndFoldedWords() throws Exception {
        mvc.perform(get("/api/v1/stores?city=Gəncə"))
                // The second by its branch (#485).
                .andExpect(jsonPath("$[*].slug", org.hamcrest.Matchers.contains("nergiz-gold", "semender-zerger")));
        mvc.perform(get("/api/v1/stores?q=NƏRGİZ")).andExpect(jsonPath("$[*].slug").value("nergiz-gold"));
        mvc.perform(get("/api/v1/stores?q=xezer inci")).andExpect(jsonPath("$[*].slug").value("xezer-inci"));
        mvc.perform(get("/api/v1/stores?q=zerger&city=Bakı")).andExpect(jsonPath("$", hasSize(2)));
        mvc.perform(get("/api/v1/stores?q=lənkəran")).andExpect(jsonPath("$[*].slug").value("yeni-ulduz"));
        mvc.perform(get("/api/v1/stores?q=nothing")).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/v1/stores?q=" + "a".repeat(101))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("q"));
    }

    /** #485: a branch counts in the city filter of the stores and of the catalog. */
    @Test
    void theCityFilterCountsBranches() throws Exception {
        jdbc.update("""
                INSERT INTO store_branches (store_id, position, city, address, phone, has_whatsapp)
                SELECT id, 0, 'Gəncə', 'Test küçəsi 1', '+994500000099', FALSE FROM stores WHERE slug = 'ayzer-zerger'
                """);
        em.clear();
        mvc.perform(get("/api/v1/stores?city=Gəncə"))
                .andExpect(jsonPath("$[*].slug", org.hamcrest.Matchers.contains("ayzer-zerger", "nergiz-gold", "semender-zerger")))
                .andExpect(jsonPath("$[0].branchCities[0]").value("Gəncə"))
                .andExpect(jsonPath("$[1].branchCities").doesNotExist());
        mvc.perform(get("/api/v1/products?city=Gəncə")).andExpect(jsonPath("$.totalElements").value(30));
        mvc.perform(get("/api/v1/products?city=Bakı&store=ayzer-zerger"))
                .andExpect(jsonPath("$.totalElements").value(10));
    }

    @Test
    void filtersByWhatTheStoreBuysOrRepairs() throws Exception {
        mvc.perform(get("/api/v1/stores?service=REPAIR"))
                .andExpect(jsonPath("$[*].slug", org.hamcrest.Matchers.contains("lale-atelye", "semender-zerger")))
                .andExpect(jsonPath("$[0].jewelerServices.repairContact.phone").value("+994500000002"))
                .andExpect(jsonPath("$[1].jewelerServices.repairContact.phone").value("+994500000011"));
        mvc.perform(get("/api/v1/stores?service=BUY"))
                .andExpect(jsonPath("$[*].slug").value("semender-zerger"));
        mvc.perform(get("/api/v1/stores?service=REPAIR&city=Gəncə"))
                .andExpect(jsonPath("$[*].slug").value("semender-zerger"));
        mvc.perform(get("/api/v1/stores?service=REPAIR&city=Şəki")).andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/v1/stores")).andExpect(jsonPath("$[0].jewelerServices").doesNotExist());
        mvc.perform(get("/api/v1/stores?service=PAWN")).andExpect(status().isBadRequest());
    }

    @Test
    void storePageHasContactDetails() throws Exception {
        mvc.perform(get("/api/v1/stores/lale-atelye"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(2))
                .andExpect(jsonPath("$.whatsapp").value("+994500000002"))
                .andExpect(jsonPath("$.openingHours").value("Mo-Sa 10:00-20:00"))
                .andExpect(jsonPath("$.description.ru").value("Серебро ручной работы и минималистичный дизайн."))
                .andExpect(jsonPath("$.geo").isEmpty())
                .andExpect(jsonPath("$.productCount").value(10))
                .andExpect(jsonPath("$.sellerKind").value("PRECIOUS"))
                .andExpect(jsonPath("$.createdAt").value("2026-09-01T05:00:00Z"));
        // What a store sells is public (#128): the page tells the buyer a store also sells bijouterie.
        mvc.perform(get("/api/v1/stores/yeni-ulduz")).andExpect(jsonPath("$.sellerKind").value("MIXED"));
        mvc.perform(get("/api/v1/stores/no-such-store")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("not_found"));
    }

    @Test
    void storeProductsUseTheCatalogFiltersInsideTheStore() throws Exception {
        mvc.perform(get("/api/v1/stores/lale-atelye/products?size=5&page=1&sort=newest"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(10))
                .andExpect(jsonPath("$.content", hasSize(5)))
                .andExpect(jsonPath("$.content[*].store.slug", everyItem(is("lale-atelye"))));
        // The store of the path wins over a store parameter.
        mvc.perform(get("/api/v1/stores/lale-atelye/products?store=ayzer-zerger"))
                .andExpect(jsonPath("$.totalElements").value(10))
                .andExpect(jsonPath("$.content[*].store.slug", everyItem(is("lale-atelye"))));
        mvc.perform(get("/api/v1/stores/lale-atelye/products?metal=SILVER"))
                .andExpect(jsonPath("$.content[*].metal", everyItem(is("SILVER"))));
        mvc.perform(get("/api/v1/stores/lale-atelye/products?size=500")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/stores/no-such-store/products")).andExpect(status().isNotFound());
    }

    /** #639: a store and its pieces are labelled with their materials, whether it has a VOEN or not. */
    @Test
    void aBijouterieStoreIsLabelledWithItsMaterials() throws Exception {
        Object[] steel = (Object[]) em.createNativeQuery("SELECT p.id, p.store_id, s.slug FROM products p"
                + " JOIN stores s ON s.id = p.store_id WHERE p.material = 'STAINLESS_STEEL' AND p.status = 'APPROVED'"
                + " ORDER BY p.id LIMIT 1").getSingleResult();
        String store = "/api/v1/stores/" + steel[2];
        for (String taxId : new String[] {"1234567891", null}) {
            voen(steel[1], taxId);
            em.clear();
            mvc.perform(get("/api/v1/products?ids=" + steel[0]))
                    .andExpect(jsonPath("$[0].material").value("STAINLESS_STEEL"));
            mvc.perform(get(store)).andExpect(jsonPath("$.materials", hasItem("STAINLESS_STEEL")));
            mvc.perform(get("/api/v1/stores"))
                    .andExpect(jsonPath("$[?(@.slug == '" + steel[2] + "')].materials[*]", hasItem("STAINLESS_STEEL")));
        }

        // Names of their own: the suggestions are cached by their words.
        em.createNativeQuery("UPDATE products SET name_az = 'Metaladsinagi' WHERE id = ?1").setParameter(1, steel[0])
                .executeUpdate();
        mvc.perform(get("/api/v1/search/suggest?q=metaladsinagi"))
                .andExpect(jsonPath("$.products", hasSize(1)))
                .andExpect(jsonPath("$.products[0].material").value("STAINLESS_STEEL"))
                .andExpect(jsonPath("$.products[0].metal").isEmpty());
        em.createNativeQuery("UPDATE products SET name_az = 'Qizilsinagi' WHERE id = (SELECT min(p.id) FROM products p"
                + " WHERE p.metal = 'GOLD' AND p.status = 'APPROVED')").executeUpdate();
        mvc.perform(get("/api/v1/search/suggest?q=qizilsinagi"))
                .andExpect(jsonPath("$.products[0].metal").value("GOLD"))
                .andExpect(jsonPath("$.products[0].fineness").isNumber());

        em.createNativeQuery("UPDATE stores SET seller_kind = 'PRECIOUS' WHERE id = ?1").setParameter(1, steel[1])
                .executeUpdate();
        em.clear();
        mvc.perform(get(store)).andExpect(jsonPath("$.materials").doesNotExist());

        // A store of precious jewelry is labelled with its metals (#741).
        em.createNativeQuery("UPDATE stores SET seller_kind = 'PRECIOUS' WHERE id = (SELECT p.store_id FROM products p"
                + " WHERE p.name_az = 'Qizilsinagi')").executeUpdate();
        em.clear();
        Object gold = em.createNativeQuery("SELECT s.slug FROM products p JOIN stores s ON s.id = p.store_id"
                + " WHERE p.name_az = 'Qizilsinagi'").getSingleResult();
        mvc.perform(get("/api/v1/stores/" + gold)).andExpect(jsonPath("$.metals", hasItem("GOLD")));
        mvc.perform(get("/api/v1/stores"))
                .andExpect(jsonPath("$[?(@.slug == '" + gold + "')].metals[*]", hasItem("GOLD")));
    }

    private void voen(Object storeId, String taxId) {
        em.createNativeQuery("UPDATE stores SET seller_kind = 'FASHION', makes_gold = false,"
                + " makes_silver = false, makes_diamond = false, tax_id = CAST(?1 AS varchar) WHERE id = ?2")
                .setParameter(1, taxId).setParameter(2, storeId).executeUpdate();
        em.clear();
    }

    @Test
    void storeWithALogoGetsABucketUrl() throws Exception {
        Store store = data.approvedStore(data.merchant());
        store.setLogoKey("stores/" + TestData.next() + "/logo.webp");
        em.flush();
        mvc.perform(get("/api/v1/stores/" + store.getSlug()))
                .andExpect(jsonPath("$.logoUrl").value("http://localhost:9000/jeparla-public/" + store.getLogoKey()));
    }

    @Test
    void nearMeSortsByDistanceWithoutCachingTheAnswer() throws Exception {
        Store lale = em.createQuery("select s from Store s where s.slug = 'lale-atelye'", Store.class).getSingleResult();
        Store nergiz = em.createQuery("select s from Store s where s.slug = 'nergiz-gold'", Store.class)
                .getSingleResult();
        lale.setGeo(new java.math.BigDecimal("40.377700"), new java.math.BigDecimal("49.841400"));
        nergiz.setGeo(new java.math.BigDecimal("40.682800"), new java.math.BigDecimal("46.360600"));
        em.flush();

        mvc.perform(get("/api/v1/stores?near=40.3800,49.8400"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$", hasSize(6)))
                .andExpect(jsonPath("$[0].slug").value("lale-atelye"))
                .andExpect(jsonPath("$[0].distanceKm").value("0.3"))
                .andExpect(jsonPath("$[1].slug").value("nergiz-gold"))
                // Stores without coordinates come last, without a distance.
                .andExpect(jsonPath("$[2].distanceKm").doesNotExist());
        mvc.perform(get("/api/v1/stores")).andExpect(jsonPath("$[0].distanceKm").doesNotExist());
        mvc.perform(get("/api/v1/stores?near=north")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("catalog.invalid_near"));
    }
}
