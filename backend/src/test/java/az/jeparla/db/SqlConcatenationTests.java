package az.jeparla.db;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * Guard against SQL injection (#438): values reach SQL as parameters ({@code ?}, {@code :name}), never joined
 * into its text. A variable next to a piece of SQL fails the build; constants ({@code UPPER_CASE}) may be joined.
 *
 * <p>This is a tripwire for the usual mistake, not a proof: it reads the source line by line and does not follow
 * a string that is built elsewhere.
 */
class SqlConcatenationTests {

    private static final Path SOURCES = Path.of("src/main/java");

    /** Files that do join variables, each read by hand, and why that is safe. Add one only after the same review. */
    private static final Map<String, String> REVIEWED = Map.of(
            "SearchSql.java", "joins column names and parameter names; every word goes through param()",
            "SearchTermsQuery.java", "joins column names and parameter names; every word is a parameter",
            "InterestQueries.java", "storeFilter is one of two fixed texts; the id is :storeId",
            "StorePlanNotices.java", "column is one of two fixed names");

    private static final Pattern USES_SQL = Pattern.compile(
            "JdbcTemplate|JdbcClient|createNativeQuery|createQuery\\(|prepareStatement|@Query|\\bSELECT\\b");
    private static final String KEYWORD =
            "\\b(?i:select|insert into|update|delete from|from|where|and|or|order by|like|limit|offset|set|in|values)\\b";
    private static final String VARIABLE = "[a-z]\\w*(?:[.(]|\\b)";
    /** {@code "... WHERE x = " + value}, also after a text block. */
    private static final Pattern VALUE_AFTER = Pattern.compile(
            "(?:\"[^\"]*" + KEYWORD + "[^\"]*\"|\"\"\")\\s*\\+\\s*" + VARIABLE);
    /** {@code value + " AND ..."}. */
    private static final Pattern VALUE_BEFORE = Pattern.compile(
            "(?<![\\w.])[a-z]\\w*(?:\\.\\w+|\\([^()\"\\n]*\\))*\\s*\\+\\s*\"['%)\\s]*" + KEYWORD);

    private static final String SQL_TEXT =
            "(?:\"\"\"(?:(?!\"\"\")[\\s\\S])*?" + KEYWORD + "(?:(?!\"\"\")[\\s\\S])*\"\"\"|\"[^\"\\n]*" + KEYWORD + "[^\"\\n]*\")";
    /** Arguments up to the first one that starts with a small letter; constants are fine. */
    private static final String ARGUMENTS = "\\((?:\\s*[A-Z][A-Z0-9_]*\\s*,)*\\s*" + VARIABLE;
    /** {@code "... WHERE x = '%s'".formatted(value)}. */
    private static final Pattern FORMATTED = Pattern.compile(SQL_TEXT + "\\s*\\)?\\s*\\.formatted" + ARGUMENTS);
    /** {@code String.format("... WHERE x = '%s'", value)}. */
    private static final Pattern FORMAT = Pattern.compile("String\\.format\\(\\s*" + SQL_TEXT
            + "(?:\\s*,\\s*[A-Z][A-Z0-9_]*)*\\s*,\\s*" + VARIABLE);
    /** {@code sql.append("... WHERE x = ").append(value)}, also as two statements. */
    private static final Pattern APPENDED = Pattern.compile(
            "\\.append\\(\\s*" + SQL_TEXT + "\\s*\\)(?:\\s*;\\s*\\w+)?\\s*\\.append\\(\\s*" + VARIABLE);

    @Test
    void sqlIsNeverJoinedWithAVariable() throws IOException {
        Map<String, String> found = new TreeMap<>();
        try (Stream<Path> files = Files.walk(SOURCES)) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
                String name = file.getFileName().toString();
                String source = Files.readString(file);
                if (!REVIEWED.containsKey(name) && USES_SQL.matcher(source).find()) {
                    String match = joined(source);
                    if (match != null) {
                        found.put(name, match);
                    }
                }
            }
        }
        assertThat(found).as("SQL joined with a variable: pass the value as a parameter instead").isEmpty();
    }

    @Test
    void reviewedFilesStillExist() throws IOException {
        try (Stream<Path> files = Files.walk(SOURCES)) {
            assertThat(files.map(f -> f.getFileName().toString())).containsAll(REVIEWED.keySet());
        }
    }

    @Test
    void theGuardSeesTheUsualMistakes() {
        assertThat(joined("jdbc.query(\"SELECT * FROM users WHERE email = '\" + email + \"'\", mapper)")).isNotNull();
        assertThat(joined("\"select u from User u where u.email = \" + request.login()")).isNotNull();
        assertThat(joined("sql = sql + \" AND city = 'x'\"")).isNotNull();
        assertThat(joined("\"\"\"\n  SELECT 1 WHERE id =\n  \"\"\" + id")).isNotNull();
        assertThat(joined("\"SELECT id FROM users WHERE email = '%s'\".formatted(email)")).isNotNull();
        assertThat(joined("\"\"\"\n  SELECT id FROM %s\n  WHERE email = '%s'\n  \"\"\".formatted(TABLE, email)")).isNotNull();
        assertThat(joined("String.format(\"SELECT id FROM users WHERE email = '%s'\", email)")).isNotNull();
        assertThat(joined("sql.append(\" WHERE email = '\").append(email)")).isNotNull();
        assertThat(joined("sql.append(\" WHERE email = '\");\n  sql.append(email);")).isNotNull();

        assertThat(joined("\"DELETE FROM %s WHERE at < ?\".formatted(TABLE)")).isNull();
        assertThat(joined("sql.append(\" WHERE \").append(PUBLIC)")).isNull();
        assertThat(joined("jdbc.query(\"SELECT id FROM users WHERE email = ?\", mapper, email)")).isNull();
        assertThat(joined("jdbc.query(WAITING + \" GROUP BY s.id LIMIT ? OFFSET ?\", mapper)")).isNull();
        assertThat(joined("\"select p from Product p where p.slug = :slug and \" + PUBLIC")).isNull();
    }

    /** The first place where {@code source} joins SQL with a variable, or null. */
    private static String joined(String source) {
        String code = source.lines()
                .filter(line -> !line.strip().startsWith("*") && !line.strip().startsWith("//"))
                .reduce("", (a, b) -> a + b + "\n");
        for (Pattern pattern : new Pattern[] {VALUE_AFTER, VALUE_BEFORE, FORMATTED, FORMAT, APPENDED}) {
            Matcher matcher = pattern.matcher(code);
            if (matcher.find()) {
                return matcher.group().strip();
            }
        }
        return null;
    }
}
