package az.jeparla.skin;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Skin masks of AI model photos, bound from {@code jeparla.skin-tone.*}.
 *
 * @param enabled   off: no model is downloaded, photos wait and the product page has no slider for them
 * @param threads   CPU threads of the models
 * @param modelsDir where the model files are kept
 */
@ConfigurationProperties("jeparla.skin-tone")
public record SkinToneProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("1") int threads,
        Path modelsDir) {
}
