package az.jeparla.ai;

import az.jeparla.ai.dto.PublicAiModelDto;
import az.jeparla.common.web.CachePolicy;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Public and the same for everyone: the models a new seller picks from before there is an account (#582). */
@RestController
@Tag(name = "Catalog: AI models", description = "Active AI models of the library (public)")
public class PublicAiModelController {

    private final AiModelCatalog catalog;

    public PublicAiModelController(AiModelCatalog catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/api/v1/ai-models")
    @Transactional(readOnly = true)
    @Operation(summary = "Active AI models with a photo: id, name and first photo only")
    public ResponseEntity<List<PublicAiModelDto>> models() {
        return ResponseEntity.ok().cacheControl(CachePolicy.CATALOG).body(catalog.selectable(null).stream()
                .map(model -> new PublicAiModelDto(model.id(), model.name(), model.images().getFirst().url()))
                .toList());
    }
}
