package az.jeparla.ai;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** The AI models a store picked (#496, V88), in order. Call inside the service's transaction. */
@Component
class StoreTryOnModels {

    private final JdbcTemplate jdbc;

    StoreTryOnModels(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    List<Long> of(long storeId) {
        return jdbc.queryForList("SELECT model_id FROM store_try_on_models WHERE store_id = ? ORDER BY position",
                Long.class, storeId);
    }

    /**
     * The store's last on-model job of each model it has used, by job id. A model already used for
     * {@code imageId} comes before all others, so a repeated event names the same models again.
     */
    Map<Long, Long> lastJobs(long storeId, long imageId) {
        Map<Long, Long> last = new HashMap<>();
        jdbc.query("SELECT model_id, CASE WHEN bool_or(source_image_id = ?) THEN -1 ELSE max(id) END AS last_job"
                + " FROM ai_jobs WHERE store_id = ? AND kind = 'VIRTUAL_TRY_ON' AND model_id IS NOT NULL"
                + " GROUP BY model_id",
                row -> {
                    last.put(row.getLong("model_id"), row.getLong("last_job"));
                }, imageId, storeId);
        return last;
    }

    /**
     * The models in the order their turn comes (#582): one used longest ago, or never, first; the store's order
     * decides between equals. So a store with many models uses all of them across its products.
     */
    static List<Long> inTurn(List<Long> modelIds, Map<Long, Long> lastJobs) {
        return modelIds.stream().sorted(Comparator.comparing((Long id) -> lastJobs.getOrDefault(id, 0L))).toList();
    }

    void replace(long storeId, List<Long> modelIds) {
        jdbc.update("DELETE FROM store_try_on_models WHERE store_id = ?", storeId);
        for (int i = 0; i < modelIds.size(); i++) {
            jdbc.update("INSERT INTO store_try_on_models (store_id, position, model_id) VALUES (?, ?, ?)", storeId,
                    i, modelIds.get(i));
        }
    }
}
