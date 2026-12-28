package az.jeparla.sample;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Sample store pages, bound from {@code jeparla.samples.*}.
 *
 * @param linkTtl how long a take-over link works ({@code JEPARLA_SAMPLE_LINK_TTL})
 */
@ConfigurationProperties("jeparla.samples")
public record SampleProperties(@DefaultValue("14d") Duration linkTtl) {

    public SampleProperties {
        if (linkTtl.compareTo(Duration.ofHours(1)) < 0 || linkTtl.compareTo(Duration.ofDays(60)) > 0) {
            throw new IllegalArgumentException("jeparla.samples.link-ttl must be between 1 hour and 60 days");
        }
    }
}
