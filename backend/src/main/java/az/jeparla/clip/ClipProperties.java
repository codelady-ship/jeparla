package az.jeparla.clip;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Automatic clips of product photos, bound from {@code jeparla.clips.*}.
 *
 * @param enabled   off: no model is downloaded, photos stay PENDING and the cabinet does not mention clips
 * @param ffmpeg    the ffmpeg program
 * @param threads   CPU threads of the model and of ffmpeg
 * @param modelsDir where the depth model file is kept
 */
@ConfigurationProperties("jeparla.clips")
public record ClipProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("ffmpeg") String ffmpeg,
        @DefaultValue("1") int threads,
        Path modelsDir) {
}
