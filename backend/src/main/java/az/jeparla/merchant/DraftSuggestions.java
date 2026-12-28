package az.jeparla.merchant;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Suggestions for a draft from the text of its catalog page (#129): a name, a price in manat and a weight in
 * grams, and the page text itself (cleaned, at most {@value #MAX_TEXT} characters) so the product form can read
 * the category, metal, fineness and description from it (frontend {@code lib/merchant/autofill.ts}, same rules
 * for numbers). Only suggestions: the seller sees them in the form and confirms or changes them, nothing is
 * published from here. Numbers are {@link BigDecimal} ("4,20" = "4.20").
 */
record DraftSuggestions(String name, BigDecimal price, BigDecimal weight, String text) {

    private static final int MAX_NAME = 120;
    static final int MAX_TEXT = 4000;
    /** A weight without a label above this is not trusted (a year, a model number). */
    private static final BigDecimal MAX_UNLABELLED_WEIGHT = BigDecimal.valueOf(1000);

    private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;

    /** "1 250" is one number, but "585 450" is a fineness and a price, never 585450. */
    private static final String NUM = "((?!(?:375|583|585|750|875|916|925|950|999)[ \\u00A0]\\d{3}(?!\\d))"
            + "\\d{1,3}(?:[ \\u00A0]\\d{3})+(?!\\d)|\\d+)";

    /** "1 250,50 AZN", "990 ₼", "45 manat", "₼ 300", "AZN 1250". */
    private static final Pattern PRICE = Pattern.compile(
            "(?<![\\d.,])" + NUM + "(?:[.,](\\d{1,2}))?\\s*(?:₼|azn|manat|man\\.|манат)"
                    + "|(?:₼|azn)\\s*" + NUM + "(?:[.,](\\d{1,2}))?",
            FLAGS);

    /** "Qiymət: 450", "Price 450", "Цена: 450" without a currency. */
    private static final Pattern PRICE_LABEL = Pattern.compile(
            "(?:qiymət|qiymet|price|цена|стоимость)\\s*[:\\-]?\\s*" + NUM + "(?:[.,](\\d{1,2}))?(?!\\d)",
            FLAGS);

    /** "4,2 q", "3.25 gr", "5 g", "4,2 г", "3 qram". */
    private static final Pattern WEIGHT = Pattern.compile(
            "(?<![\\d.,])(\\d{1,4})(?:[.,](\\d{1,3}))?\\s*(?:qram|gram|qr|gr|q|g|гр|г)(?![\\p{L}\\p{N}])", FLAGS);

    /** "Çəki: 3,2", "Weight 3.2", "Вес: 3,2": a labelled weight wins over a bare one. */
    private static final Pattern WEIGHT_LABEL = Pattern.compile(
            "(?:çəki|ceki|çeki|weight|вес|масса)\\s*[:\\-]?\\s*(\\d{1,4})(?:[.,](\\d{1,3}))?(?!\\d)", FLAGS);

    /** Azerbaijani phone numbers (+994 50 585 12 34, 055 585 12 34) and other long digit runs. */
    private static final Pattern PHONE = Pattern.compile(
            "(?:\\+\\s?994|(?<![\\d.,])0)[\\s-]?\\(?\\d{2}\\)?[\\s-]?\\d{3}[\\s-]?\\d{2}[\\s-]?\\d{2}(?!\\d)"
                    + "|(?<![\\d.,])\\d{1,4}(?:[\\s-]\\d{2,4}){3,}(?!\\d)");

    /** "2025 г.", "2024 il": a year, not grams. */
    private static final Pattern YEAR = Pattern.compile(
            "(?<![\\d.,])(?:19|20)\\d{2}\\s*(?:г\\.|год|ил|il|year|г)(?![\\p{L}\\p{N}])", FLAGS);

    private static final Pattern CURRENCY_WORD = Pattern.compile(
            "₼|(?<!\\p{L})(?:azn|manat|man\\.|манат)(?!\\p{L})", FLAGS);

    // Context of a number, on folded text (#598): the same rules as frontend lib/merchant/autofill.ts, keep both alike.
    private static final Pattern PART_END = Pattern.compile(
            "[,;|/]\\s|\\.\\s|\\n|₼|(?<!\\p{L})(?:azn|manat|манат)");
    private static final Pattern RANGE_BEFORE = Pattern.compile("\\d\\s*[-–—]\\s*$");
    private static final Pattern RANGE_AFTER = Pattern.compile("^\\s*[-–—]\\s*\\d");
    private static final Pattern OTHER_CURRENCY = Pattern.compile(
            "^\\s*(?:usd|dollar|\\$|eur|€|руб|р\\.|₽|rub|tl|₺|try|доллар|евро)");
    private static final Pattern NEW_PRICE = Pattern.compile("yeni\\s+qiymet|yeni\\s*:?\\s*$|endiriml[ie]|new price"
            + "|(?<!\\p{L})now(?!\\p{L})|нов\\p{L}*\\s+цен|со скидкой|endirim(?:den)?\\s+(?:sonra"
            + "|qiymet(?!d[ea]n))|after discount"
            + "|sale price|после скидк");
    /** "500 AZN, 350 AZN endirimdən sonra"; not "500 AZN endirimdən sonra 350 AZN". */
    private static final Pattern NEW_PRICE_AFTER = Pattern.compile("^\\s*\\(?\\s*(?:endirimden\\s+sonra"
            + "|endirim\\s+qiymeti|after discount|после скидки)(?!\\s*[:\\-–—]?\\s*\\d)");
    private static final String MONEY_WORD = "(?:₼|azn|manat|man\\.|манат)";
    private static final Pattern CURRENCY_FIRST = Pattern.compile("^\\s*" + MONEY_WORD);
    /** "Çatdırılma: Bakı 5 AZN, rayonlar 10 AZN": the later amounts of a delivery list. */
    private static final Pattern DELIVERY_LIST = Pattern.compile("(?:catdirilma|delivery|shipping|доставк)[^\\n]*\\d\\s*"
            + MONEY_WORD + "(?![^\\n]*(?:qiymet|price|цен|стоимост))");
    /** "1 qram 150 AZN", "150 AZN/q": the price of a gram, not of the piece. */
    private static final Pattern PER_GRAM_BEFORE = Pattern.compile("(?:(?:(?<![\\d.,])1\\s*|(?<!\\p{L})bir\\s+)"
            + "(?:qram\\p{L}*|gram\\p{L}*|qr|gr|q|g|грам\\p{L}*|гр|г)|(?<!\\p{L})(?:qrami|per gram|за грамм))"
            + "\\s*[:=\\-–—]?\\s*$");
    private static final Pattern PER_GRAM_AFTER = Pattern.compile(
            "^\\s*(?:/|per\\s|за\\s|bir\\s)\\s*(?:1\\s*)?(?:qr|gr|q|g|г)");
    /** "1 qram 150 AZN": the unit of a price. */
    private static final Pattern PRICE_FOLLOWS = Pattern.compile(
            "^\\s*[:=\\-–—]?\\s*" + NUM + "(?:[.,]\\d{1,3})?\\s*" + MONEY_WORD);
    /** An old price, a discount or a delivery fee. */
    private static final String NOT_PRICE_WORDS = "kohne|evvelki|old price|(?<!\\p{L})was(?!\\p{L})|стар\\p{L}*\\s+цен"
            + "|раньше|endirim|discount|скидк|(?:catdirilma|delivery|shipping|доставк)"
            + "(?!\\p{L}*\\s+(?:pulsuz|odenissiz|daxil|ile(?!\\p{L})|var(?!\\p{L}|\\s*:)|free|included|бесплатн|включен))";
    /** A part of the price: "ayda 45 AZN", "hər ay 45 AZN", "ilkin ödəniş 100 AZN", "beh 50 AZN". */
    private static final String INSTALMENT = "(?<!\\p{L})(?:ayda|ayliq|ayina|her\\s+ay(?!\\p{L})|ilkin|avans"
            + "|beh(?!\\p{L}{3})|per month|monthly"
            + "|deposit|в месяц|ежемесячн|первонач|задаток|аванс)";
    /** "hissə-hissə 45 AZN", "kredit 45 AZN", "12 ay 45 AZN", but not "zəmanət 12 ay" or "kredit var"; after the amount it says only how one may pay. */
    private static final String IN_PARTS = "(?<!\\p{L})(?:hisse[\\s-]+hisse|taksit|kredit(?!siz|\\s+(?:var(?!i)|yox))|кредит|рассрочк"
            + "|instal?lment)|(?<!(?:zemanet|qaranti|гаранти)\\p{L}{0,4}\\s{0,3}[:\\-–—]?\\s{0,3}\\d?)\\d\\s*ay\\s*[:=x*\\-–—]?\\s*$";
    /** "45 AZN/ay", "45 AZN/month"; not "450 AZN / Ay formalı". */
    private static final Pattern PER_MONTH_AFTER = Pattern.compile(
            "^\\s*/\\s*(?:ay|month|mo|мес\\p{L}*)(?!\\p{L}|\\s+(?:formal|sekil))");
    private static final String REGION = "(?<!\\p{L})(?:rayon|bolge|region|район|регион)";
    private static final Pattern NOT_THE_PRICE = Pattern.compile(NOT_PRICE_WORDS + "|" + INSTALMENT + "|"
            + IN_PARTS + "|" + REGION
            + "(?!u(?!\\p{L}))");
    /** "10 AZN rayonlar" is a fee; "480 AZN rayonlara göndərilir" is the price. */
    private static final Pattern NOT_THE_PRICE_AFTER = Pattern.compile("^\\s*\\(?\\s*(?:" + REGION
            + "\\p{L}*\\s*(?:$|[,;.)])|(?:" + REGION + "\\p{L}*\\s+)?(?:" + NOT_PRICE_WORDS + "|" + INSTALMENT + "))");
    /** "Çatdırılma pulsuz 100 AZN-dən": from which amount the delivery is free. */
    private static final Pattern DELIVERY = Pattern.compile("catdirilma|delivery|shipping|доставк");
    private static final Pattern FROM_AMOUNT = Pattern.compile(
            "^\\s*-?\\s*d[ea]n(?!\\p{L})|^\\s*ve\\s+(?:yuxari|artiq|cox)");
    private static final Pattern FROM_BEFORE = Pattern.compile(
            "(?<!\\p{L})(?:от|свыше|from|over|above)\\s*$");
    /** "ölçü 17 450 AZN": a size or a model number run into the price. */
    private static final Pattern NUMBERED_BEFORE = Pattern.compile(
            "(?:olcu\\p{L}*|size|размер\\p{L}*|№|model|модель|kod|код)\\s*[.:#№]?\\s*$");
    /** Stones and pearls by their first letters. */
    private static final String STONE = "(?<!\\p{L})(?:"
            + "brilyant|das|qas|almaz|zirkon|sirkon|mirvari|zumrud|yaqut|rubin|sapfir|safir"
            + "|ametist|topaz|opal|granat|firuze|eqiq|oniks|moissanit|stones?|diamonds?|pearls?"
            + "|emerald|ruby|rubies|sapphire|amethyst|garnet|turquoise|камн|камен|бриллиант"
            + "|алмаз|жемчуг|изумруд|рубин|сапфир|аметист|топаз|опал|гранат|бирюз|циркон|фианит"
            + "|муассанит"
            + ")\\p{L}*";
    /** "Brilyant (0,25 q)", "вес камня 0,3 г", "daşın ümumi çəkisi 0,3 q": the stone's weight, not the piece's. */
    private static final Pattern STONE_BEFORE = Pattern.compile(STONE + "\\s*(?:umumi\\s*|total\\s*|общ\\p{L}*\\s*)?"
            + "(?:ceki\\p{L}*|weight|вес)?\\s*[(:\\-–—]*\\s*$");
    /** "Daşlar: 5 ədəd, 0,3 q": a line about the stones. */
    private static final Pattern STONE_LINE = Pattern.compile("^\\s*(?:" + STONE
            + "\\s*:|(?:das(?:lar)?|stones?|камни|камень)\\s*[-–—]\\s)");
    /** "Daş: sapfir, çəki: 3,2 q", "Камень: сапфир, вес изделия 3,2 г": the piece's own weight; under a gram the stone's. */
    private static final Pattern PIECE_WEIGHT = Pattern.compile("(?:вес|масса)\\s+изделия\\s*[:\\-–—]?\\s*$"
            + "|(?:mehsulun|memulatin|uzuyun|sirganin|zencirin|qolbagin|asqinin|boyunbaginin)"
            + "\\s+(?:umumi\\s+)?cekisi\\s*[:\\-–—]?\\s*$");
    private static final Pattern NEW_PART = Pattern.compile("[,;]\\s*$");
    /** A lone "0,3 q" with only "brilyant" on the next line. */
    private static final Pattern STONE_BELOW = Pattern.compile("^[^\\S\\n]*\\n\\s*" + STONE + "\\s*(?:\\n|$)");
    /** "0,3 q brilyant"; not "3,2 q brilyant qaşlı", "3,2 q daşlı": there the piece is weighed. */
    private static final Pattern STONE_AFTER = Pattern.compile("^\\s*\\(?\\s*(?!\\p{L}*l[iu](?!\\p{L})"
            + "|\\p{L}+\\s+(?:qas|das)\\p{L}*l[iu](?!\\p{L}))" + STONE);
    private static final Pattern NOT_GRAMS = Pattern.compile("^\\s*(?:mq|mg|мг|ct|karat|кар)");

    private static final Pattern HASHTAGS = Pattern.compile("(?:#[\\p{L}\\p{N}_]+[\\s,.]*)+");

    static DraftSuggestions of(String pageText) {
        if (pageText == null || pageText.isBlank()) {
            return new DraftSuggestions(null, null, null, null);
        }
        String numbers = withoutPhonesAndYears(pageText);
        return new DraftSuggestions(name(pageText), price(numbers).orElse(null), weight(numbers).orElse(null),
                text(pageText));
    }

    /** Phone numbers and years are blanked before any number is read. */
    static String withoutPhonesAndYears(String text) {
        return YEAR.matcher(PHONE.matcher(text).replaceAll(" ")).replaceAll(" ");
    }

    /**
     * Lower case with Azerbaijani letters as ASCII, one character for one, so positions stay the same. Not
     * {@code String.toLowerCase}: it looks at the letters around every Greek capital sigma, so a page full of them
     * took seconds.
     */
    private static String fold(String text) {
        char[] out = text.toCharArray();
        for (int i = 0; i < out.length; i++) {
            out[i] = switch (out[i]) {
                case 'İ', 'ı' -> 'i';
                case 'ə', 'Ə' -> 'e';
                case 'ş', 'Ş' -> 's';
                case 'ç', 'Ç' -> 'c';
                case 'ğ', 'Ğ' -> 'g';
                case 'ö', 'Ö' -> 'o';
                case 'ü', 'Ü' -> 'u';
                default -> Character.toLowerCase(out[i]);
            };
        }
        return new String(out);
    }

    /** The words of the same part of the line before a number: after the last comma, sentence or price. */
    private static String before(String text, int at) {
        String[] parts = PART_END.split(text.substring(Math.max(0, at - 60), at), -1);
        return parts[parts.length - 1];
    }

    private static String lineBefore(String text, int at) {
        return text.substring(Math.max(text.lastIndexOf('\n', at - 1) + 1, at - 120), at);
    }

    /** The words after a number, on its own line. */
    private static String after(String text, int end) {
        String next = text.substring(end, Math.min(text.length(), end + 30));
        int line = next.indexOf('\n');
        return line < 0 ? next : next.substring(0, line);
    }

    /** The one value of a list; two different ones do not say which is this piece's. */
    private static Optional<BigDecimal> only(List<BigDecimal> values) {
        BigDecimal first = values.getFirst();
        return values.stream().allMatch(v -> v.compareTo(first) == 0) ? Optional.of(first) : Optional.empty();
    }

    /**
     * The price of the piece (#598): the one marked as new or discounted, else the only one left without old
     * prices, discounts and delivery fees. Two different prices, a range or another currency give nothing.
     */
    static Optional<BigDecimal> price(String raw) {
        String text = fold(raw);
        for (Pattern pattern : List.of(PRICE, PRICE_LABEL)) {
            List<BigDecimal> marked = new ArrayList<>();
            List<BigDecimal> plain = new ArrayList<>();
            Matcher m = pattern.matcher(text);
            while (m.find()) {
                boolean first = pattern == PRICE_LABEL || m.group(1) != null;
                String whole = first ? m.group(1) : m.group(3);
                String words = before(text, m.start());
                // After a labelled number its currency: "qiymət: 45 azn/ay" is read like "45 azn/ay" (#643).
                String after = CURRENCY_FIRST.matcher(after(text, m.end())).replaceFirst("");
                if (OTHER_CURRENCY.matcher(after).find()) {
                    continue;
                }
                if (RANGE_BEFORE.matcher(words).find() || RANGE_AFTER.matcher(after).find()
                        || (!whole.chars().allMatch(Character::isDigit) && NUMBERED_BEFORE.matcher(words).find())) {
                    return Optional.empty();
                }
                Optional<BigDecimal> value = money(whole, first ? m.group(2) : m.group(4));
                if (value.isEmpty()) {
                    continue;
                }
                if (PER_GRAM_BEFORE.matcher(words).find() || PER_GRAM_AFTER.matcher(after).find()
                        || PER_MONTH_AFTER.matcher(after).find()) {
                    continue;
                }
                String line = lineBefore(text, m.start());
                if (FROM_AMOUNT.matcher(after).find() && DELIVERY.matcher(line + after).find()
                        || FROM_BEFORE.matcher(words).find() && DELIVERY.matcher(line).find()) {
                    continue;
                }
                if (NEW_PRICE.matcher(words).find() || NEW_PRICE_AFTER.matcher(after).find()) {
                    marked.add(value.get());
                } else if (DELIVERY_LIST.matcher(lineBefore(text, m.start())).find()) {
                    continue;
                } else if (!NOT_THE_PRICE.matcher(words).find() && !NOT_THE_PRICE_AFTER.matcher(after).find()) {
                    plain.add(value.get());
                }
            }
            if (!marked.isEmpty() || !plain.isEmpty()) {
                return only(marked.isEmpty() ? plain : marked);
            }
        }
        return Optional.empty();
    }

    private static Optional<BigDecimal> money(String whole, String cents) {
        BigDecimal value = new BigDecimal(whole.replace(" ", "").replace(" ", "")
                + (cents == null ? "" : "." + cents)).setScale(2, RoundingMode.UNNECESSARY);
        return value.signum() > 0 && value.precision() - value.scale() <= 10 ? Optional.of(value) : Optional.empty();
    }

    /** The piece's weight: labelled first; never a stone's, milligrams, a range or one of two different weights. */
    static Optional<BigDecimal> weight(String raw) {
        String text = fold(raw);
        for (Pattern pattern : List.of(WEIGHT_LABEL, WEIGHT)) {
            List<BigDecimal> found = new ArrayList<>();
            Matcher m = pattern.matcher(text);
            while (m.find()) {
                String words = before(text, m.start());
                String after = after(text, m.end());
                String line = lineBefore(text, m.start());
                boolean ownWeight = PIECE_WEIGHT.matcher(words).find()
                        || pattern == WEIGHT_LABEL && !"0".equals(m.group(1)) && NEW_PART.matcher(line).find();
                if (STONE_LINE.matcher(line).find() && !ownWeight
                        || pattern == WEIGHT && "0".equals(m.group(1)) && line.isBlank()
                                && STONE_BELOW.matcher(text.substring(m.end())).find()
                        || STONE_BEFORE.matcher(words).find() || STONE_AFTER.matcher(after).find()
                        || NOT_GRAMS.matcher(after).find()) {
                    continue;
                }
                if (RANGE_BEFORE.matcher(words).find() || RANGE_AFTER.matcher(after).find()) {
                    return Optional.empty();
                }
                if (pattern == WEIGHT && "1".equals(m.group(1)) && m.group(2) == null
                        && PRICE_FOLLOWS.matcher(after).find()) {
                    continue;
                }
                grams(m, pattern == WEIGHT_LABEL ? BigDecimal.valueOf(10_000) : MAX_UNLABELLED_WEIGHT)
                        .ifPresent(found::add);
            }
            if (!found.isEmpty()) {
                return only(found);
            }
        }
        return Optional.empty();
    }

    private static Optional<BigDecimal> grams(Matcher m, BigDecimal max) {
        BigDecimal value = new BigDecimal(m.group(1) + (m.group(2) == null ? "" : "." + m.group(2)));
        return value.signum() > 0 && value.compareTo(max) <= 0
                ? Optional.of(value.setScale(3, RoundingMode.UNNECESSARY))
                : Optional.empty();
    }

    /**
     * The page text as stored: control characters (PostgreSQL refuses NUL) removed, spaces within a line collapsed,
     * blank lines dropped, cut to {@value #MAX_TEXT} characters (a longer line is cut, never a surrogate pair);
     * null when nothing is left.
     */
    static String text(String pageText) {
        StringBuilder out = new StringBuilder();
        for (String raw : pageText.split("\\R")) {
            String line = raw.replaceAll("\\p{Cntrl}", " ").strip().replaceAll("\\s+", " ");
            if (line.isEmpty()) {
                continue;
            }
            int room = MAX_TEXT - out.length() - (out.isEmpty() ? 0 : 1);
            if (line.length() > room) {
                int end = room;
                if (end > 0 && Character.isHighSurrogate(line.charAt(end - 1))) {
                    end--;
                }
                String cut = line.substring(0, Math.max(end, 0)).strip();
                if (!cut.isEmpty()) {
                    out.append(out.isEmpty() ? "" : "\n").append(cut);
                }
                break;
            }
            out.append(out.isEmpty() ? "" : "\n").append(line);
        }
        return out.isEmpty() ? null : out.toString();
    }

    /**
     * The first line that reads like a name: letters, 3 to 120 characters, no price or weight (labelled or not),
     * no phone number and not only hashtags.
     */
    static String name(String text) {
        for (String raw : text.split("\\R")) {
            String line = raw.strip().replaceAll("\\s+", " ");
            // Letters only from a currency word ("12.450 AZN") do not make a name.
            String words = CURRENCY_WORD.matcher(line).replaceAll(" ");
            if (line.length() < 3 || line.length() > MAX_NAME || words.chars().noneMatch(Character::isLetter)) {
                continue;
            }
            if (PRICE.matcher(line).find() || PRICE_LABEL.matcher(line).find() || WEIGHT.matcher(line).find()
                    || WEIGHT_LABEL.matcher(line).find() || PHONE.matcher(line).find()
                    || HASHTAGS.matcher(line).matches()) {
                continue;
            }
            return line;
        }
        return null;
    }
}
