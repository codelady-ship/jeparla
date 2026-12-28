package az.jeparla.sample;

import az.jeparla.common.error.ApiException;
import az.jeparla.notification.SupportProperties;
import az.jeparla.sample.SampleRows.StoreRow;
import az.jeparla.sample.dto.SampleLinkDto;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * One-time links that hand a sample page to its store (#646). A link stands in for a password: 256 random bits in the
 * fragment of the address, which browsers never send (no access log, no {@code Referer}), stored only as SHA-256,
 * used once and only for a while. Whoever uses it gets a store that is not public before an admin approves it.
 */
@Service
public class SampleLinks {

    /** The sign-up chat, in the language most of the stores write. */
    private static final String PATH = "/az/sell/chat#token=";
    private static final int MAX_TOKEN = 128;

    private final SampleStores samples;
    private final SampleProperties properties;
    private final SupportProperties site;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public SampleLinks(SampleStores samples, SampleProperties properties, SupportProperties site, Clock clock) {
        this.samples = samples;
        this.properties = properties;
        this.site = site;
        this.clock = clock;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public SampleLinkDto issue(long sampleStoreId) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = clock.instant().plus(properties.linkTtl());
        samples.setLink(sampleStoreId, hash(token), expiresAt);
        return new SampleLinkDto(site.siteUrl() + PATH + token, expiresAt);
    }

    /** The page of a link that still works. */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<StoreRow> find(String token) {
        return usable(token) ? samples.byLink(hash(token), clock.instant()) : Optional.empty();
    }

    /** The same with its row locked, for the store that is being opened; 409 when the link does not work. */
    @Transactional(propagation = Propagation.MANDATORY)
    public StoreRow use(String token) {
        return (usable(token) ? samples.lockByLink(hash(token), clock.instant()) : Optional.<StoreRow>empty())
                .orElseThrow(() -> new ApiException(HttpStatus.CONFLICT, "sample.link_invalid", "sampleToken"));
    }

    private static boolean usable(String token) {
        return token != null && !token.isBlank() && token.length() <= MAX_TOKEN;
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }
}
