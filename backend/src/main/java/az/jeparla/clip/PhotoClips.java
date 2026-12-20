package az.jeparla.clip;

import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** What the code that removes photos needs to know about their clips. */
@Component
public class PhotoClips {

    private final JdbcTemplate jdbc;

    PhotoClips(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * The clip file of a photo that is about to be removed. Locks the photo's row, so a clip that gets ready at
     * this moment is either seen here or finds no photo any more and is deleted by the worker.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<String> keyForRemoval(long imageId) {
        return jdbc.query("SELECT clip_key FROM product_images WHERE id = ? FOR UPDATE",
                (rs, n) -> Optional.ofNullable(rs.getString(1)), imageId).stream().flatMap(Optional::stream)
                .findFirst();
    }
}
