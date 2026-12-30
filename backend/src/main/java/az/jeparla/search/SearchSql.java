package az.jeparla.search;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntFunction;

/**
 * Builds the ranked search statements (#38) over the generated {@code search_text} columns (folded
 * with {@code jeparla_fold}, trigram GIN indexes). Every value is a bound parameter; the SQL text
 * depends only on the number of words and synonyms (and whether a word matches a category or store). Scores are computed and ordered in SQL and never
 * read into Java (they are {@code real}).
 *
 * <p><b>Matching.</b> Every query word must match (AND). A word matches a text when it is a word of
 * the text, starts a word of the text, a synonym of it starts a word of the text, or (3+ letters)
 * its trigram {@code word_similarity} with the text is at least {@value #FUZZY_THRESHOLD}: "uzk"
 * finds "üzük", "кольцо" finds "кольца".
 *
 * <p><b>Ranking</b> (higher first), per word, then averaged over the words:
 * <ul>
 *   <li>1.0 the word is a whole word of the text, 0.8 it starts a word, 0.7 a synonym starts a word,
 *       up to 0.6 typo match (0.6 x similarity), so exact and prefix matches always beat typos;</li>
 *   <li>products: a word in the product name counts fully, in its category name x0.75, in its store
 *       name x0.5 (the mock also finds products by store and category name); a word for bijouterie finds
 *       FASHION products by their kind, 0.7 like a synonym (#544);</li>
 *   <li>phrase bonus: a store or category name equal to the whole query +1.0, starting with it +0.5
 *       (a store searched by its name comes first); a product name starting with the query +0.3,
 *       containing it as consecutive words +0.2.</li>
 * </ul>
 * Ties: products and stores by id (the catalog order), categories by the admin sort order.
 *
 * <p><b>Indexes</b> (#151). The scores are expressions the trigram GIN indexes cannot serve, so each
 * statement first narrows the rows with a pre-filter per word that the indexes can serve: {@code LIKE 'w%'}
 * and {@code LIKE '% w%'} (the word or a synonym starts a word) and {@code text %> 'w'} (trigram word
 * similarity at least {@code pg_trgm.word_similarity_threshold}, set to {@value #PREFILTER_THRESHOLD} for
 * every connection in application.yml). Every row a score can match passes the pre-filter, so it changes
 * neither the results nor their order, only how many rows are scored. Products are found by their category
 * and store through the ids {@link SearchTermsQuery} looked up (literal lists, B-tree indexes on the product).
 */
final class SearchSql {

    static final String FUZZY_THRESHOLD = "0.5";
    /**
     * {@code pg_trgm.word_similarity_threshold} of the pre-filter: a little below {@link #FUZZY_THRESHOLD}, so
     * the index finds every typo match whatever the rounding of the similarity; the exact check is the score.
     */
    static final String PREFILTER_THRESHOLD = "0.45";

    /** Category ids the public sees: active, under active ancestors only (CategoryTree in SQL). */
    static final String VISIBLE_CATEGORIES = """
            WITH RECURSIVE visible (id) AS (
                SELECT c.id FROM categories c WHERE c.parent_id IS NULL AND c.active
                UNION ALL
                SELECT c.id FROM categories c JOIN visible v ON c.parent_id = v.id WHERE c.active)
            """;

    /** A listed product (#37): p product, s store. */
    static final String LISTED_PRODUCT = """
            p.status = 'APPROVED' AND p.deleted_at IS NULL AND s.status = 'APPROVED'
              AND p.category_id IN (SELECT id FROM visible)
              AND EXISTS (SELECT 1 FROM product_variants lv WHERE lv.product_id = p.id AND lv.deleted_at IS NULL)""";

    private final SearchTerms terms;
    private final Map<String, Object> params = new LinkedHashMap<>();

    SearchSql(SearchTerms terms) {
        this.terms = terms;
    }

    Map<String, Object> params() {
        return params;
    }

    // ------------------------------------------------------------------ statements

    /** {@code [id, total]} of the listed products on one page, best first. */
    String productPage(int limit, long offset) {
        param("limit", limit);
        param("offset", offset);
        return VISIBLE_CATEGORIES + "SELECT x.id, count(*) OVER () FROM (" + scoredProducts("p.id") + ") x"
                + where() + orderBy("x.id") + " LIMIT :limit OFFSET :offset";
    }

    /** Number of matching listed products (for a page after the last one). */
    String productCount() {
        return VISIBLE_CATEGORIES + "SELECT count(*) FROM (" + scoredProducts("p.id") + ") x" + where();
    }

    /** {@code [slug, name_az, name_en, name_ru, price, currency, kind, material, store without a VOEN]} of the best products (header suggestions). */
    String productSuggestions(int limit) {
        param("limit", limit);
        return VISIBLE_CATEGORIES + "SELECT x.slug, x.name_az, x.name_en, x.name_ru, d.price, d.currency,"
                + " x.material, x.metal, d.fineness FROM ("
                + scoredProducts("p.id, p.slug, p.name_az, p.name_en, p.name_ru, p.material, p.metal") + ") x"
                + " JOIN LATERAL (SELECT v.price, v.currency, f.value AS fineness FROM product_variants v"
                + " LEFT JOIN finenesses f ON f.id = v.fineness_id"
                + " WHERE v.product_id = x.id AND v.deleted_at IS NULL ORDER BY v.price, v.id LIMIT 1) d ON TRUE"
                + where() + orderBy("x.id") + " LIMIT :limit";
    }

    /**
     * {@code [store slug, ref]} of the shown products of the prepared pages (#675), matched like listed products,
     * also by the words of their material (#700). No pre-filter: there are a few hundred at most, and they have no search index.
     */
    String sampleProducts(int limit) {
        param("limit", limit);
        String names = "jeparla_fold(concat_ws(' ', p.name_az, p.name_en, p.name_ru, jeparla_material_words(p.material)))";
        StringBuilder sql = new StringBuilder("SELECT x.slug, x.ref FROM (SELECT p.id, m.slug, p.ref, 0 AS bonus");
        for (int i = 0; i < terms.words().size(); i++) {
            sql.append(", GREATEST(").append(wordScore(i, names))
                    .append(", 0.75 * ").append(wordScore(i, "coalesce(c.search_text, '')"))
                    .append(", 0.5 * ").append(wordScore(i, "jeparla_fold(m.name)"))
                    .append(terms.words().get(i).bijouterie()
                            ? ", CASE WHEN p.material IS NOT NULL THEN 0.7 ELSE 0 END" : "")
                    .append(") AS m").append(i);
        }
        return sql.append(" FROM sample_products p JOIN sample_stores m ON m.id = p.sample_store_id")
                .append(" LEFT JOIN categories c ON c.id = p.category_id")
                .append(" WHERE m.status = 'OPEN' AND p.hidden_by IS NULL OFFSET 0) x")
                .append(where()).append(orderBy("x.id")).append(" LIMIT :limit").toString();
    }

    /** Ids of the best APPROVED stores. */
    String storeIds(int limit) {
        return stores("x.id", limit);
    }

    /** {@code [slug, name, city]} of the best APPROVED stores. */
    String storeSuggestions(int limit) {
        return stores("x.slug, x.name, x.city", limit);
    }

    /** Ids of the best visible categories. */
    String categoryIds(int limit) {
        return categories("x.id", limit);
    }

    /** {@code [slug, name_az, name_en, name_ru]} of the best visible categories. */
    String categorySuggestions(int limit) {
        return categories("x.slug, x.name_az, x.name_en, x.name_ru", limit);
    }

    // ------------------------------------------------------------------ building blocks

    private String stores(String columns, int limit) {
        param("limit", limit);
        StringBuilder sql = new StringBuilder("SELECT ").append(columns)
                .append(" FROM (SELECT s.id, s.slug, s.name, s.city");
        for (int i = 0; i < terms.words().size(); i++) {
            sql.append(", ").append(wordScore(i, "s.search_text")).append(" AS m").append(i);
        }
        sql.append(", ").append(namePhraseBonus(List.of("s.name"))).append(" AS bonus")
                .append(" FROM stores s WHERE s.status = 'APPROVED'").append(everyWord(i -> wordFilter(i, "s.search_text")))
                .append(" OFFSET 0) x")
                .append(where()).append(orderBy("x.id")).append(" LIMIT :limit");
        return sql.toString();
    }

    private String categories(String columns, int limit) {
        param("limit", limit);
        StringBuilder sql = new StringBuilder(VISIBLE_CATEGORIES).append("SELECT ").append(columns)
                .append(" FROM (SELECT c.id, c.slug, c.name_az, c.name_en, c.name_ru, c.sort_order");
        for (int i = 0; i < terms.words().size(); i++) {
            sql.append(", ").append(wordScore(i, "c.search_text")).append(" AS m").append(i);
        }
        sql.append(", ").append(namePhraseBonus(List.of("c.name_az", "c.name_en", "c.name_ru"))).append(" AS bonus")
                .append(" FROM categories c WHERE c.id IN (SELECT id FROM visible)")
                .append(everyWord(i -> wordFilter(i, "c.search_text")))
                .append(" OFFSET 0) x")
                .append(where()).append(orderBy("x.sort_order, x.id")).append(" LIMIT :limit");
        return sql.toString();
    }

    /**
     * Listed products with one score column per word ({@code m0, m1 ...}) and {@code bonus}.
     * {@code OFFSET 0} keeps PostgreSQL from inlining the subquery, so each score is computed once.
     */
    private String scoredProducts(String columns) {
        StringBuilder sql = new StringBuilder("SELECT ").append(columns);
        for (int i = 0; i < terms.words().size(); i++) {
            sql.append(", GREATEST(").append(wordScore(i, "p.search_text"))
                    .append(", 0.75 * ").append(wordScore(i, "c.search_text"))
                    .append(", 0.5 * ").append(wordScore(i, "jeparla_fold(s.name)"))
                    .append(terms.words().get(i).bijouterie()
                            ? ", CASE WHEN p.material_kind = 'FASHION' THEN 0.7 ELSE 0 END" : "")
                    .append(") AS m").append(i);
        }
        sql.append(", ").append(productPhraseBonus()).append(" AS bonus")
                .append(" FROM products p JOIN stores s ON s.id = p.store_id JOIN categories c ON c.id = p.category_id")
                .append(" WHERE ").append(LISTED_PRODUCT).append(everyWord(this::productFilter)).append(" OFFSET 0");
        return sql.toString();
    }

    // ------------------------------------------------------------------ index pre-filters (#151)

    /** {@code " AND (...) AND (...)"} with one condition per word; "" for a blank query. */
    private String everyWord(IntFunction<String> condition) {
        StringBuilder sql = new StringBuilder();
        for (int i = 0; i < terms.words().size(); i++) {
            sql.append(" AND ").append(condition.apply(i));
        }
        return sql.toString();
    }

    /**
     * Word {@code i} may match the product: its name passes {@link #wordFilter}, or its category or store is one
     * whose search text passes it ({@link SearchTermsQuery} found their ids). The store score reads the folded
     * store name, a part of {@code stores.search_text} (name and city): what matches the name matches that text
     * too. The ids are literal lists, so the planner estimates how many products they bring. A word for
     * bijouterie also lets every FASHION product through.
     */
    private String productFilter(int i) {
        SearchTerms.Word word = terms.words().get(i);
        StringBuilder sql = new StringBuilder("(").append(wordFilter(i, "p.search_text"));
        if (!word.categoryIds().isEmpty()) {
            sql.append(" OR p.category_id IN (").append(param("w" + i + "c", word.categoryIds())).append(")");
        }
        if (!word.storeIds().isEmpty()) {
            sql.append(" OR p.store_id IN (").append(param("w" + i + "t", word.storeIds())).append(")");
        }
        if (word.bijouterie()) {
            sql.append(" OR p.material_kind = 'FASHION'");
        }
        return sql.append(")").toString();
    }

    /**
     * Index-friendly condition that holds for every text {@link #wordScore} gives more than 0: the text contains
     * the word or a synonym (one trigram regex {@code ~ 'w|s1|s2'}; forms under 3 letters as two {@code LIKE}s of
     * a word start), or (3+ letters) the trigram word similarity reaches {@value #PREFILTER_THRESHOLD}.
     */
    private String wordFilter(int i, String text) {
        SearchTerms.Word word = terms.words().get(i);
        List<String> any = new ArrayList<>();
        List<String> forms = new ArrayList<>();
        forms.add(word.text());
        forms.addAll(word.synonyms());
        // One trigram regex for every form of 3+ letters (one index scan instead of two per form); "contains"
        // is wider than "starts a word", which is all a pre-filter needs. Shorter forms have no inner trigram,
        // only the padded ones of a word start, so they keep the two LIKEs.
        List<String> alternatives = new ArrayList<>();
        for (int j = 0; j < forms.size(); j++) {
            String form = forms.get(j);
            if (form.codePointCount(0, form.length()) >= SearchTerms.MIN_FUZZY_LENGTH) {
                alternatives.add(regexLiteral(form));
            } else {
                any.add(text + " LIKE " + param("w" + i + "f" + j + "b", form + "%"));
                any.add(text + " LIKE " + param("w" + i + "f" + j + "p", "% " + form + "%"));
            }
        }
        if (!alternatives.isEmpty()) {
            any.add(text + " ~ " + param("w" + i + "r", String.join("|", alternatives)));
        }
        if (word.fuzzy()) {
            // text %> w is w <% text: word_similarity(w, text) >= pg_trgm.word_similarity_threshold.
            any.add(text + " %> " + param("w" + i, word.text()));
        }
        return "(" + String.join(" OR ", any) + ")";
    }

    /** {@code text} as a literal in a PostgreSQL regular expression: every non-letter, non-digit escaped. */
    static String regexLiteral(String text) {
        StringBuilder regex = new StringBuilder();
        text.codePoints().forEach(c -> {
            if (!Character.isLetterOrDigit(c)) {
                regex.append('\\');
            }
            regex.appendCodePoint(c);
        });
        return regex.toString();
    }

    /** {@code CASE} giving the score of word {@code i} against a folded text, 0 when it does not match. */
    private String wordScore(int i, String text) {
        SearchTerms.Word word = terms.words().get(i);
        String padded = "(' ' || " + text + " || ' ')";
        StringBuilder sql = new StringBuilder("CASE")
                .append(" WHEN ").append(padded).append(" LIKE ").append(param("w" + i + "e", "% " + word.text() + " %"))
                .append(" THEN 1.0")
                .append(" WHEN ").append(padded).append(" LIKE ").append(param("w" + i + "p", "% " + word.text() + "%"))
                .append(" THEN 0.8");
        List<String> synonyms = new ArrayList<>();
        for (int j = 0; j < word.synonyms().size(); j++) {
            synonyms.add(padded + " LIKE " + param("w" + i + "s" + j, "% " + word.synonyms().get(j) + "%"));
        }
        if (!synonyms.isEmpty()) {
            sql.append(" WHEN ").append(String.join(" OR ", synonyms)).append(" THEN 0.7");
        }
        if (word.fuzzy()) {
            String similarity = "word_similarity(" + param("w" + i, word.text()) + ", " + text + ")";
            sql.append(" WHEN ").append(similarity).append(" >= ").append(FUZZY_THRESHOLD)
                    .append(" THEN 0.6 * ").append(similarity);
        }
        return sql.append(" ELSE 0 END").toString();
    }

    /** +1.0 when a name (folded) is the whole query, +0.5 when it starts with it. */
    private String namePhraseBonus(List<String> nameColumns) {
        if (terms.isBlank()) {
            return "0";
        }
        String phrase = param("phrase", terms.phrase());
        String prefix = param("phrasePrefix", terms.phrase() + "%");
        List<String> equal = new ArrayList<>();
        List<String> starts = new ArrayList<>();
        for (String column : nameColumns) {
            equal.add("jeparla_fold(" + column + ") = " + phrase);
            starts.add("jeparla_fold(" + column + ") LIKE " + prefix);
        }
        return "CASE WHEN " + String.join(" OR ", equal) + " THEN 1.0 WHEN " + String.join(" OR ", starts)
                + " THEN 0.5 ELSE 0 END";
    }

    /** +0.3 when the product name starts with the query, +0.2 when it has the query as consecutive words. */
    private String productPhraseBonus() {
        if (terms.isBlank()) {
            return "0";
        }
        String prefix = param("phrasePrefix", terms.phrase() + "%");
        String inside = param("phraseInside", "% " + terms.phrase() + "%");
        return "CASE WHEN p.search_text LIKE " + prefix + " THEN 0.3 WHEN (' ' || p.search_text) LIKE " + inside
                + " THEN 0.2 ELSE 0 END";
    }

    /** Every word matches. */
    private String where() {
        if (terms.isBlank()) {
            return "";
        }
        List<String> conditions = new ArrayList<>();
        for (int i = 0; i < terms.words().size(); i++) {
            conditions.add("x.m" + i + " > 0");
        }
        return " WHERE " + String.join(" AND ", conditions);
    }

    /** Best first (average word score plus the phrase bonus), then {@code ties}; a blank query only by {@code ties}. */
    private String orderBy(String ties) {
        if (terms.isBlank()) {
            return " ORDER BY " + ties;
        }
        List<String> scores = new ArrayList<>();
        for (int i = 0; i < terms.words().size(); i++) {
            scores.add("x.m" + i);
        }
        return " ORDER BY ((" + String.join(" + ", scores) + ") / " + terms.words().size() + " + x.bonus) DESC, "
                + ties;
    }

    private String param(String name, Object value) {
        params.put(name, value);
        return ":" + name;
    }
}
