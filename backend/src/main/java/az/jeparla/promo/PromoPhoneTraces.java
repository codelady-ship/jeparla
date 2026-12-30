package az.jeparla.promo;

import az.jeparla.verification.DeclarationRetentionProperties;
import az.jeparla.verification.LabelPseudonym;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * What stays of the phone number of a used promo code after its account is deleted (#441, V110): a hash under
 * {@code JEPARLA_PSEUDONYM_KEY}, so that the same number does not get a second discount. Without the key nothing is
 * kept (a warning): numbers are few enough to guess a hash without a secret.
 */
@Component
public class PromoPhoneTraces {

    private static final Logger log = LoggerFactory.getLogger(PromoPhoneTraces.class);

    private final JdbcTemplate jdbc;
    private final LabelPseudonym pseudonym;

    public PromoPhoneTraces(JdbcTemplate jdbc, DeclarationRetentionProperties properties) {
        this.jdbc = jdbc;
        this.pseudonym = properties.enabled() ? new LabelPseudonym(properties.pseudonymKey()) : null;
    }

    /**
     * Call in the transaction that deletes the account, before the row goes. Locks the code, so a store that enters it
     * at the same moment is either seen here or finds no code any more.
     */
    public void keepUsedPhoneOf(long userId) {
        jdbc.query("SELECT id, customer_phone FROM promo_codes WHERE user_id = ? FOR UPDATE", rs -> {
            Boolean used = jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM promo_uses WHERE code_id = ?)",
                    Boolean.class, rs.getLong("id"));
            if (!Boolean.TRUE.equals(used)) {
                return;
            }
            if (pseudonym == null) {
                log.warn("A used promo code leaves no trace: JEPARLA_PSEUDONYM_KEY is not set");
                return;
            }
            jdbc.update("INSERT INTO promo_used_phones (phone_hash) VALUES (?) ON CONFLICT DO NOTHING",
                    hash(rs.getString("customer_phone")));
        }, userId);
    }

    /** True when a deleted account already used a code with this normalized number. */
    boolean used(String phone) {
        return pseudonym != null && Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM promo_used_phones WHERE phone_hash = ?)", Boolean.class, hash(phone)));
    }

    /** The number may have a code again (#696); whether there was a trace of it. */
    boolean release(String phone) {
        return pseudonym != null
                && jdbc.update("DELETE FROM promo_used_phones WHERE phone_hash = ?", hash(phone)) == 1;
    }

    /** The prefix keeps these hashes apart from those of the seller declarations, which use the same key. */
    private String hash(String phone) {
        return pseudonym.of("promo-phone:" + phone);
    }
}
