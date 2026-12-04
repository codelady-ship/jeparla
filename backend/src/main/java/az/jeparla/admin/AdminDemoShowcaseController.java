package az.jeparla.admin;

import az.jeparla.admin.dto.DemoShowcaseDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Demo showcase (#320): ADMIN only, audited. Off until an admin loads it. */
@RestController
@RequestMapping("/api/v1/admin/demo-showcase")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin: demo showcase", description = "Invented demo stores while the catalog is empty (ADMIN)")
public class AdminDemoShowcaseController {

    private final AdminDemoShowcaseService showcase;

    public AdminDemoShowcaseController(AdminDemoShowcaseService showcase) {
        this.showcase = showcase;
    }

    @GetMapping
    @Operation(summary = "How many demo stores and products are in the catalog")
    public DemoShowcaseDto status() {
        return showcase.status();
    }

    @PostMapping
    @Operation(summary = "Load the demo showcase (3 demo stores, 18 products); 409 when it is already loaded")
    public DemoShowcaseDto load() {
        return showcase.load();
    }

    @DeleteMapping
    @Operation(summary = "Remove every demo store with its products and demo owner accounts")
    public DemoShowcaseDto remove() {
        return showcase.remove();
    }
}
