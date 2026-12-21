package az.jeparla.ai;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** The AI models a store picked (#496, V88), in order. Call inside the service's transaction. */
@Component
class StoreTryOnModels {

    /** How many models a store may pick. */
    static final int MAX = 2;

    private final JdbcTemplate jdbc;

    StoreTryOnModels(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    List<Long> of(long storeId) {
        return jdbc.queryForList("SELECT model_id FROM store_try_on_models WHERE store_id = ? ORDER BY position",
                Long.class, storeId);
    }

    void replace(long storeId, List<Long> modelIds) {
        jdbc.update("DELETE FROM store_try_on_models WHERE store_id = ?", storeId);
        for (int i = 0; i < modelIds.size(); i++) {
            jdbc.update("INSERT INTO store_try_on_models (store_id, position, model_id) VALUES (?, ?, ?)", storeId,
                    i, modelIds.get(i));
        }
    }
}
