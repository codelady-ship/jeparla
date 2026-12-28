package az.jeparla.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Every action code the code writes to the audit log has a label in the three languages of the panel (#442), so an
 * admin never reads a raw code. Reads the sources: a code passed as a literal, chosen by a condition, kept in an
 * {@code action} variable or joined from a prefix ({@link #JOINED}) is found. No database.
 */
class AuditCodeLabelsTests {

    private static final Path SOURCES = Path.of("src/main/java");
    private static final Path MESSAGES = Path.of("..", "frontend", "messages");

    /** Codes that are joined from a prefix and a status. A prefix that is not here fails the test: list its codes. */
    private static final Map<String, List<String>> JOINED = Map.of(
            "STORE_", List.of("STORE_APPROVED", "STORE_REJECTED", "STORE_BLOCKED"),
            "PRODUCT_", List.of("PRODUCT_APPROVED", "PRODUCT_RETURNED", "PRODUCT_DEACTIVATED"),
            "STORE_PLAN_", List.of("STORE_PLAN_FREE", "STORE_PLAN_PREMIUM"));

    private static final Pattern CALL = Pattern.compile("\\baudit(?:Service)?\\s*\\.(record|recordAs)\\(");
    private static final Pattern CODE = Pattern.compile("\"([A-Z]+(?:_[A-Z]+)*_?)\"");

    @Test
    void everyWrittenCodeHasALabelInEveryLanguage() throws IOException {
        Set<String> codes = writtenCodes();
        // One of each way a code is written: literal, condition, variable, helper method, joined.
        assertThat(codes).contains("PROMO_SETTINGS", "METAL_SIBLING_REMOVED", "AI_MODEL_DEACTIVATED",
                "DOCUMENT_CHANGES_REQUESTED", "CAMPAIGN_PAUSED", "STORE_PLAN_PREMIUM", "STORE_BLOCKED",
                "ACCOUNT_DELETED").hasSizeGreaterThan(80);
        for (String language : List.of("az", "en", "ru")) {
            JsonNode labels = JsonMapper.builder().build()
                    .readTree(Files.readString(MESSAGES.resolve(language + ".json"))).get("Admin").get("auditCode");
            assertThat(codes).as("Admin.auditCode in " + language + ".json")
                    .allSatisfy(code -> assertThat(labels.path(code).asString("")).as(code).isNotBlank());
        }
    }

    private static Set<String> writtenCodes() throws IOException {
        Set<String> codes = new TreeSet<>();
        try (Stream<Path> files = Files.walk(SOURCES)) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
                String source = Files.readString(file);
                if (file.endsWith("AuditService.java")) {
                    // Writes ACCOUNT_DELETED itself; its record methods only pass the code on.
                    addLiterals(source.replaceAll("(?s)/\\*\\*.*?\\*/", ""), codes, file);
                    continue;
                }
                Matcher call = CALL.matcher(source);
                while (call.find()) {
                    int argument = "recordAs".equals(call.group(1)) ? 1 : 0;
                    String action = argument(source, call.end(), argument);
                    // A variable: every code of the file is taken, wherever the variable gets it from.
                    addLiterals(action.contains("\"") ? action : source, codes, file);
                }
            }
        }
        return codes;
    }

    private static void addLiterals(String text, Set<String> codes, Path file) {
        Matcher literal = CODE.matcher(text);
        while (literal.find()) {
            String code = literal.group(1);
            if (code.endsWith("_")) {
                assertThat(JOINED).as("codes joined in " + file).containsKey(code);
                codes.addAll(JOINED.get(code));
            } else if (code.contains("_")) {
                codes.add(code);
            }
        }
    }

    /** The {@code index}-th argument of the call whose arguments start at {@code from}. */
    private static String argument(String source, int from, int index) {
        int depth = 0;
        int start = from;
        int found = 0;
        for (int i = from; i < source.length(); i++) {
            char c = source.charAt(i);
            if (c == '(' || c == '{') {
                depth++;
            } else if ((c == ')' || c == '}') && depth-- == 0 || c == ',' && depth == 0) {
                if (found++ == index) {
                    return source.substring(start, i);
                }
                start = i + 1;
            }
        }
        throw new IllegalStateException("Unclosed call");
    }
}
