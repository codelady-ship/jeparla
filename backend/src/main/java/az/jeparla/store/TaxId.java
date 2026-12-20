package az.jeparla.store;

/**
 * The VOEN (Azerbaijani taxpayer number), 10 digits: two for the territory, six for the serial number, a check digit
 * and the taxpayer's kind, 1 for a legal person and 2 for a natural person. Frontend: {@code lib/seller/tax-id.ts}.
 *
 * <p>The tax service names the parts (OECD TIN sheet) but does not publish how the check digit is made. The weights
 * are the ones of python-stdnum ({@code stdnum.az.voen}), which hold for all 190 real numbers of its test data.
 * A well-formed number can still belong to nobody or to somebody else: only an admin's check tells that.
 */
public final class TaxId {

    private static final int[] WEIGHTS = {4, 1, 8, 6, 2, 7, 5, 3};

    private TaxId() {
    }

    /** Ten digits with the right check digit and taxpayer kind. */
    public static boolean isValid(String taxId) {
        if (taxId == null || !taxId.matches("[0-9]{9}[12]")) {
            return false;
        }
        int sum = 0;
        for (int i = 0; i < WEIGHTS.length; i++) {
            sum += WEIGHTS[i] * (taxId.charAt(i) - '0');
        }
        return sum % 11 == taxId.charAt(8) - '0';
    }

    /** The legal form a valid number stands for. */
    public static LegalType legalType(String taxId) {
        return taxId.charAt(9) == '1' ? LegalType.COMPANY : LegalType.SOLE_TRADER;
    }
}
